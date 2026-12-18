import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosaver, contentEquals, type AutosaveState, type FailureKind } from "./autosave";

class FakeError extends Error {
  constructor(public kind: FailureKind) {
    super(kind);
  }
}

type Call = { content: string; baseVersion: number; keepalive: boolean; resolve: (v: number) => void; reject: (e: unknown) => void };

function setup() {
  let content = "v0";
  // What GET /api/documents/:id would return right now.
  const server = { content: "v0", version: 1, reachable: true };
  const calls: Call[] = [];
  const states: AutosaveState[] = [];
  const saver = new Autosaver<string>({
    initialVersion: 1,
    getContent: () => content,
    save: (c, baseVersion, { keepalive }) =>
      new Promise((resolve, reject) => {
        calls.push({ content: c, baseVersion, keepalive, resolve: (version) => resolve({ version }), reject });
      }),
    fetchLatest: async () => {
      if (!server.reachable) throw new TypeError("Failed to fetch");
      return { content: server.content, version: server.version };
    },
    onChange: (s) => states.push(s),
    classify: (e) => ({ kind: e instanceof FakeError ? e.kind : "retryable", message: "msg" }),
    debounceMs: 800,
    retryDelaysMs: [1000, 2000],
  });
  const edit = (next: string) => {
    content = next;
    saver.markChanged();
  };
  return { saver, calls, states, edit, server };
}

// Lets the awaited save promise settle inside the Autosaver.
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("Autosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("debounces a burst of edits into one save and adopts the returned version", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    await vi.advanceTimersByTimeAsync(500);
    edit("ab");
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(0);
    expect(saver.getState().status).toBe("unsaved");

    await vi.advanceTimersByTimeAsync(300);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ content: "ab", baseVersion: 1, keepalive: false });
    expect(saver.getState().status).toBe("saving");

    calls[0].resolve(2);
    await settle();
    expect(saver.getState()).toMatchObject({ status: "saved", version: 2 });
    expect(saver.hasUnsavedChanges()).toBe(false);
  });

  it("never has two saves in flight and saves edits made during a save afterwards", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(1);

    edit("abc");
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(1); // still waiting on the first request
    expect(saver.hasUnsavedChanges()).toBe(true);

    calls[0].resolve(2);
    await settle();
    expect(saver.getState().status).toBe("unsaved");
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ content: "abc", baseVersion: 2 });

    calls[1].resolve(3);
    await settle();
    expect(saver.getState()).toMatchObject({ status: "saved", version: 3 });
  });

  it("flush saves immediately, and a flush during a save runs right after it", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    expect(calls).toHaveLength(1);

    edit("ab");
    saver.flush();
    expect(calls).toHaveLength(1);

    calls[0].resolve(2);
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ content: "ab", baseVersion: 2, keepalive: false });
  });

  it("flush with nothing to save does nothing", () => {
    const { saver, calls } = setup();
    saver.flush();
    expect(calls).toHaveLength(0);
    expect(saver.getState().status).toBe("saved");
  });

  it("stops saving after a conflict and resumes from the version given to reset", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    calls[0].reject(new FakeError("conflict"));
    await settle();
    expect(saver.getState().status).toBe("conflict");

    edit("ab");
    saver.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(1);
    expect(saver.hasUnsavedChanges()).toBe(true);

    saver.reset(7);
    expect(saver.getState()).toMatchObject({ status: "saved", version: 7 });
    expect(saver.hasUnsavedChanges()).toBe(false);
    edit("fresh");
    await vi.advanceTimersByTimeAsync(800);
    expect(calls[1]).toMatchObject({ content: "fresh", baseVersion: 7 });
  });

  it("retries network failures with backoff and sends the latest content", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    calls[0].reject(new FakeError("retryable"));
    await settle();
    expect(saver.getState().status).toBe("offline");

    // Typing while offline must not push the retry back.
    edit("ab");
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ content: "ab", baseVersion: 1 });

    calls[1].reject(new FakeError("retryable"));
    await settle();
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);

    calls[2].resolve(2);
    await settle();
    expect(saver.getState()).toMatchObject({ status: "saved", version: 2 });
  });

  it("retryNow skips the remaining backoff", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    calls[0].reject(new FakeError("retryable"));
    await settle();
    saver.retryNow();
    expect(calls).toHaveLength(2);
  });

  it("does not retry fatal errors until the next edit", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    calls[0].reject(new FakeError("fatal"));
    await settle();
    expect(saver.getState()).toMatchObject({ status: "error", message: "msg" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(1);

    edit("ab");
    expect(saver.getState().status).toBe("unsaved");
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(2);
  });

  it("ignores a response that arrives after reset", async () => {
    const { saver, calls, edit } = setup();
    edit("a");
    saver.flush();
    saver.reset(5);
    calls[0].resolve(2);
    await settle();
    expect(saver.getState()).toMatchObject({ status: "saved", version: 5 });
  });

  it("treats a 409 as ours when a save landed but its response was lost", async () => {
    const { saver, calls, edit, server } = setup();
    edit("a");
    saver.flush();
    // The server stored it (version 2) but the response never arrived.
    server.content = "a";
    server.version = 2;
    calls[0].reject(new FakeError("retryable"));
    await settle();
    expect(saver.getState().status).toBe("offline");

    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[1]).toMatchObject({ content: "a", baseVersion: 1 });
    calls[1].reject(new FakeError("conflict"));
    await settle();
    expect(saver.getState()).toMatchObject({ status: "saved", version: 2 });
    expect(saver.hasUnsavedChanges()).toBe(false);
  });

  it("still reports a real conflict when the server holds someone else's content", async () => {
    const { saver, calls, edit, server } = setup();
    edit("mine");
    saver.flush();
    server.content = "theirs";
    server.version = 2;
    calls[0].reject(new FakeError("conflict"));
    await settle();
    expect(saver.getState().status).toBe("conflict");
  });

  it("retries instead of crying conflict when the check itself can't reach the server", async () => {
    const { saver, calls, edit, server } = setup();
    edit("a");
    saver.flush();
    server.reachable = false;
    calls[0].reject(new FakeError("conflict"));
    await settle();
    expect(saver.getState().status).toBe("offline");
  });

  it("after adopting our own lost save, saves edits made since", async () => {
    const { saver, calls, edit, server } = setup();
    edit("a");
    saver.flush();
    server.content = "a";
    server.version = 2;
    edit("ab");
    calls[0].reject(new FakeError("conflict"));
    await settle();
    expect(saver.getState()).toMatchObject({ status: "unsaved", version: 2 });
    await vi.advanceTimersByTimeAsync(800);
    expect(calls[1]).toMatchObject({ content: "ab", baseVersion: 2 });
  });

  describe("page hidden or closing while a save is in flight", () => {
    it("sends the newer edits at once with keepalive, and only once", async () => {
      const { saver, calls, edit } = setup();
      edit("a");
      saver.flush();
      edit("ab");
      saver.flush({ keepalive: true });
      expect(calls).toHaveLength(2);
      expect(calls[1]).toMatchObject({ content: "ab", baseVersion: 1, keepalive: true });

      // visibilitychange and pagehide often fire back to back.
      saver.flush({ keepalive: true });
      expect(calls).toHaveLength(2);
      expect(saver.hasUnsavedChanges()).toBe(true);
    });

    it("when the exit save wins, the in-flight save's 409 is recognised as ours", async () => {
      const { saver, calls, edit, server } = setup();
      edit("a");
      saver.flush();
      edit("ab");
      saver.flush({ keepalive: true });

      server.content = "ab";
      server.version = 2;
      calls[1].resolve(2);
      calls[0].reject(new FakeError("conflict"));
      await settle();
      expect(saver.getState()).toMatchObject({ status: "saved", version: 2 });
      expect(calls).toHaveLength(2);
    });

    it("when the in-flight save wins, the newer edits are saved on top of it", async () => {
      const { saver, calls, edit } = setup();
      edit("a");
      saver.flush();
      edit("ab");
      saver.flush({ keepalive: true });

      calls[0].resolve(2);
      calls[1].reject(new FakeError("conflict"));
      await settle();
      expect(calls).toHaveLength(3);
      expect(calls[2]).toMatchObject({ content: "ab", baseVersion: 2 });
      calls[2].resolve(3);
      await settle();
      expect(saver.getState()).toMatchObject({ status: "saved", version: 3 });
    });
  });
});

describe("contentEquals", () => {
  it("ignores key order and undefined keys, as jsonb round-trips do", () => {
    expect(
      contentEquals(
        { type: "doc", content: [{ type: "text", text: "hi", marks: undefined }] },
        { content: [{ text: "hi", type: "text" }], type: "doc" },
      ),
    ).toBe(true);
    expect(contentEquals({ type: "doc", content: [] }, { type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
    expect(contentEquals([1, 2], { 0: 1, 1: 2 })).toBe(false);
  });
});
