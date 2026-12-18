/**
 * Framework-free autosave state machine. The React hook wraps it; keeping it plain makes
 * the tricky timing rules (debounce, one request at a time, coalescing, retry backoff,
 * conflicts) testable with fake timers instead of a browser.
 *
 * Rules:
 * - A change starts (or restarts) a short debounce; when it fires we save.
 * - At most one regular save is in flight. Changes made during a save are not lost: they
 *   mark the document dirty again and get their own save once the current one returns.
 * - Every save sends the version we last saw. The server answers 409 if someone else
 *   saved in between; we then stop saving rather than overwrite their work.
 * - Before showing a conflict we check whether the "someone else" was actually us: a save
 *   whose response got lost, or a page-exit save racing the regular one. If the server
 *   holds exactly content we sent, we adopt its version and carry on silently.
 * - Network and 5xx failures retry with backoff; other client errors stop until the next
 *   edit (e.g. a document that is too large may become valid after the user trims it).
 * - When the page is hidden or closing while a save is in flight, edits made after that
 *   save started are sent right away in a separate keepalive request instead of waiting,
 *   because the page may not live long enough for the queued follow-up.
 */

export type SaveStatus = "saved" | "unsaved" | "saving" | "offline" | "conflict" | "error";

export type AutosaveState = {
  status: SaveStatus;
  version: number;
  /** User-facing message for "error", "offline" and "conflict". */
  message?: string;
  lastSavedAt?: Date;
};

export type SaveOptions = { keepalive: boolean };

export type SaveFn<C> = (content: C, baseVersion: number, options: SaveOptions) => Promise<{ version: number }>;

export type FailureKind = "conflict" | "retryable" | "fatal";

export type AutosaverOptions<C> = {
  initialVersion: number;
  getContent: () => C;
  save: SaveFn<C>;
  /** Reads the server's current copy; used to tell our own lost saves apart from real conflicts. */
  fetchLatest?: () => Promise<{ content: C; version: number }>;
  onChange: (state: AutosaveState) => void;
  /** Decides how a rejected save should be handled. */
  classify: (error: unknown) => { kind: FailureKind; message?: string };
  debounceMs?: number;
  retryDelaysMs?: number[];
};

export const DEFAULT_DEBOUNCE_MS = 800;
const MAX_UNCONFIRMED = 10;
export const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Structural equality for JSON documents. Key order is ignored because Postgres jsonb
 * doesn't preserve it, and keys holding `undefined` are ignored because JSON drops them.
 */
export function contentEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => contentEquals(item, b[i]));
  }
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined);
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => contentEquals(ra[k], rb[k]));
}

export class Autosaver<C> {
  private state: AutosaveState;
  private dirty = false;
  private inFlight = false;
  private flushQueued = false;
  private queuedKeepalive = false;
  private retryAttempt = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  // Bumped by reset()/dispose() so a response to a request from an earlier "life" is ignored.
  private generation = 0;
  // Counts edits, so the same edits are never sent twice as page-exit saves.
  private changeSeq = 0;
  private exitSentAtSeq = -1;
  // Content sent since the last confirmed save. Any of these may have landed even if we
  // never saw the response, so a 409 is checked against them before calling it a conflict.
  private unconfirmed: C[] = [];
  private readonly debounceMs: number;
  private readonly retryDelaysMs: number[];
  private getContent: () => C;

  constructor(private readonly options: AutosaverOptions<C>) {
    this.getContent = options.getContent;
    this.state = { status: "saved", version: options.initialVersion };
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  }

  /** Swaps where content is read from (the hook points this at the latest editor). */
  setContentSource(getContent: () => C): void {
    this.getContent = getContent;
  }

  getState(): AutosaveState {
    return this.state;
  }

  /** True while there is anything the server doesn't have yet. */
  hasUnsavedChanges(): boolean {
    return this.dirty || this.inFlight;
  }

  /** Call on every content change. Cheap: the content is only read when a save starts. */
  markChanged(): void {
    this.dirty = true;
    this.changeSeq++;
    // After a conflict, nothing is saved until the user picks the latest version.
    if (this.state.status === "conflict") return;
    // While offline the retry timer owns the schedule; resetting it on every keystroke
    // would postpone the retry indefinitely.
    if (this.state.status === "offline") return;
    if (!this.inFlight) this.setState({ status: "unsaved", message: undefined });
    this.scheduleDebounced();
  }

  /**
   * Save now. `keepalive` is for the page being hidden or closed: the request may outlive
   * the page, and edits newer than an in-flight save are sent immediately as well.
   */
  flush(options: SaveOptions = { keepalive: false }): void {
    if (this.state.status === "conflict") return;
    this.clearTimers();
    if (this.inFlight) {
      if (!this.dirty) return;
      // If the page survives, the regular path saves these edits once the current request returns.
      this.flushQueued = true;
      this.queuedKeepalive ||= options.keepalive;
      if (options.keepalive) this.sendExitSave();
      return;
    }
    if (this.dirty) void this.run(options.keepalive);
  }

  /** Skip the remaining backoff, e.g. when the browser reports it is back online. */
  retryNow(): void {
    if (this.state.status === "offline") this.flush();
  }

  /** Start over from a fresh server copy (after "Reload latest"). */
  reset(version: number): void {
    this.generation++;
    this.clearTimers();
    this.dirty = false;
    this.inFlight = false;
    this.flushQueued = false;
    this.queuedKeepalive = false;
    this.retryAttempt = 0;
    this.unconfirmed = [];
    this.setState({ status: "saved", version, message: undefined });
  }

  dispose(): void {
    this.generation++;
    this.clearTimers();
  }

  private scheduleDebounced() {
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined;
      // If a save is in flight, the follow-up after it picks these changes up.
      if (!this.inFlight && this.dirty) void this.run(false);
    }, this.debounceMs);
  }

  /**
   * Best-effort save of edits made while a regular save is in flight, for when the page is
   * going away. It uses the version we know, so it can lose the race against the in-flight
   * request; whichever lands, the conflict check in run() recognises it as ours.
   */
  private sendExitSave() {
    if (this.exitSentAtSeq === this.changeSeq) return;
    this.exitSentAtSeq = this.changeSeq;
    const generation = this.generation;
    const content = this.getContent();
    this.remember(content);
    this.options.save(content, this.state.version, { keepalive: true }).then(
      (result) => {
        if (generation !== this.generation || result.version <= this.state.version) return;
        // Only adopt the version; whether everything is saved is settled by the regular
        // path, whose own request will now 409 and be matched against this content.
        this.setState({ version: result.version, lastSavedAt: new Date() });
      },
      () => {
        // Ignored: the regular follow-up save still covers these edits if the page lives on.
      },
    );
  }

  private async run(keepalive: boolean) {
    const generation = this.generation;
    this.inFlight = true;
    this.dirty = false;
    this.setState({ status: "saving", message: undefined });

    const content = this.getContent();
    this.remember(content);
    let result: { version: number } | undefined;
    let failure: unknown;
    try {
      result = await this.options.save(content, this.state.version, { keepalive });
    } catch (error) {
      failure = error;
    }
    if (generation !== this.generation) return;

    if (result) {
      this.inFlight = false;
      // A save with our base version succeeded, so none of the earlier attempts landed.
      this.unconfirmed = [];
      this.retryAttempt = 0;
      this.setState({ version: result.version, lastSavedAt: new Date() });
      this.afterSettled();
      return;
    }

    let { kind, message } = this.options.classify(failure);
    if (kind === "conflict" && this.options.fetchLatest) {
      // Still "in flight" while we check, so no other save starts meanwhile.
      const latest = await this.options.fetchLatest().catch(() => null);
      if (generation !== this.generation) return;
      if (!latest) {
        // Couldn't tell whether it was us; try the save again later rather than alarm the user.
        kind = "retryable";
        message = "Couldn't reach the server. Retrying…";
      } else if (this.unconfirmed.some((sent) => contentEquals(sent, latest.content))) {
        this.inFlight = false;
        this.unconfirmed = [];
        this.retryAttempt = 0;
        this.setState({ version: latest.version, lastSavedAt: new Date() });
        // The dirty flag can't tell us whether the edits behind it are the ones that landed
        // (e.g. via a page-exit save), so compare what the editor holds with the server copy.
        this.dirty = !contentEquals(this.getContent(), latest.content);
        this.afterSettled();
        return;
      }
    }

    this.inFlight = false;
    // The content we tried to send is not (known to be) on the server.
    this.dirty = true;
    this.flushQueued = false;
    this.queuedKeepalive = false;
    clearTimeout(this.debounceTimer);
    this.debounceTimer = undefined;
    if (kind === "conflict") {
      this.setState({ status: "conflict", message });
    } else if (kind === "retryable") {
      const delay = this.retryDelaysMs[Math.min(this.retryAttempt, this.retryDelaysMs.length - 1)];
      this.retryAttempt++;
      this.setState({ status: "offline", message });
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        if (!this.inFlight && this.dirty) void this.run(false);
      }, delay);
    } else {
      this.setState({ status: "error", message });
    }
  }

  /** After a confirmed save: either we're done, or edits made meanwhile need their own save. */
  private afterSettled() {
    if (!this.dirty) {
      this.flushQueued = false;
      this.queuedKeepalive = false;
      this.setState({ status: "saved", message: undefined });
      return;
    }
    if (this.flushQueued) {
      const queuedKeepalive = this.queuedKeepalive;
      this.flushQueued = false;
      this.queuedKeepalive = false;
      void this.run(queuedKeepalive);
    } else {
      this.setState({ status: "unsaved", message: undefined });
      // A debounce that fired mid-save did nothing, so make sure one is pending.
      if (!this.debounceTimer) this.scheduleDebounced();
    }
  }

  private remember(content: C) {
    // Retrying the same content offline would otherwise grow this list without bound.
    if (this.unconfirmed.some((sent) => contentEquals(sent, content))) return;
    this.unconfirmed.push(content);
    if (this.unconfirmed.length > MAX_UNCONFIRMED) this.unconfirmed.shift();
  }

  private clearTimers() {
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    this.debounceTimer = undefined;
    this.retryTimer = undefined;
  }

  private setState(patch: Partial<AutosaveState>) {
    this.state = { ...this.state, ...patch };
    this.options.onChange(this.state);
  }
}
