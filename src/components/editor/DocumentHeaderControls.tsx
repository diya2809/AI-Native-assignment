"use client";

import { useId, useRef, useState } from "react";
import ShareDialog from "@/components/share/ShareDialog";
import { ApiError, Badge, api } from "@/components/ui";
import type { AutosaveState } from "./autosave";
import { useDocument } from "./DocumentContext";

const MAX_TITLE = 200; // mirrors titleSchema in lib/documents/content.ts

const ROLE_LABEL = { owner: "Owner", editor: "Editor", viewer: "Viewer" } as const;

/** Title, save status, role and Share, rendered inside AppHeader's slot. */
export default function DocumentHeaderControls() {
  const { documentId, role, canEdit, title, save, retrySave } = useDocument();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
      <TitleField key={title} />
      {canEdit && <SaveIndicator save={save} onRetry={retrySave} />}
      <span className="hidden shrink-0 sm:inline-flex">
        <Badge tone={role}>{ROLE_LABEL[role]}</Badge>
      </span>
      <div className="shrink-0">
        <ShareDialog documentId={documentId} documentTitle={title} canManage={role === "owner"} />
      </div>
    </div>
  );
}

/**
 * Inline title editing like Google Docs: click, type, and it saves on Enter or blur.
 * Esc puts the old title back. Keyed by the saved title so a reload resets the draft.
 */
function TitleField() {
  const { documentId, canEdit, title, setTitle } = useDocument();
  const [draft, setDraft] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const skipNextBlur = useRef(false);
  const errorId = useId();

  if (!canEdit) {
    return (
      <h1 className="min-w-0 flex-1 truncate px-2 text-[15px] font-medium text-ink" title={title}>
        {title}
      </h1>
    );
  }

  const commit = async () => {
    const next = draft.trim();
    if (next === title) {
      setDraft(title);
      setError(null);
      return;
    }
    if (!next) return setError("Title can't be empty.");
    if (next.length > MAX_TITLE) return setError(`Title must be ${MAX_TITLE} characters or fewer.`);

    setPending(true);
    setError(null);
    try {
      const result = await api<{ title: string }>(`/api/documents/${documentId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: next }),
      });
      // Updating the shared title re-keys this field, which resets the draft.
      setTitle(result.title);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't rename the document. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <label className="sr-only" htmlFor={`${errorId}-input`}>
        Document title
      </label>
      <input
        id={`${errorId}-input`}
        value={draft}
        // Room to paste a long title and trim it; commit() explains the real limit.
        maxLength={MAX_TITLE + 50}
        disabled={pending}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            skipNextBlur.current = true;
            setDraft(title);
            setError(null);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (skipNextBlur.current) {
            skipNextBlur.current = false;
            return;
          }
          void commit();
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="w-full min-w-0 max-w-md truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-[15px] font-medium text-ink transition-colors duration-200 ease-(--ease-smooth) hover:bg-tint focus:border-line-strong focus:bg-surface focus:outline-none disabled:text-muted aria-invalid:border-danger"
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="fade-in absolute left-0 top-full z-40 mt-1.5 max-w-xs rounded-xl border border-line bg-surface px-3 py-2 text-xs text-danger shadow-[0_8px_24px_-16px_rgba(42,34,43,0.35)]"
        >
          {error} <span className="text-muted">Esc to undo.</span>
        </p>
      )}
    </div>
  );
}

function SaveIndicator({ save, onRetry }: { save: AutosaveState; onRetry: () => void }) {
  const savedAt = save.lastSavedAt?.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  let content;
  switch (save.status) {
    case "saved":
      content = <span title={savedAt ? `Last saved at ${savedAt}` : "All changes saved"}>Saved</span>;
      break;
    case "unsaved":
    case "saving":
      content = <span>Saving…</span>;
      break;
    case "offline":
      content = (
        <span className="flex items-center gap-2" title={save.message}>
          Retrying…
          <button
            type="button"
            onClick={onRetry}
            className="hidden rounded-md px-1 text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-200 hover:decoration-ink sm:inline"
          >
            Retry now
          </button>
        </span>
      );
      break;
    case "conflict":
      content = <span className="text-danger">Conflict</span>;
      break;
    case "error":
      content = (
        <span className="text-danger" title={save.message}>
          Not saved
        </span>
      );
      break;
  }
  return (
    <div role="status" aria-live="polite" className="shrink-0 whitespace-nowrap text-xs text-muted sm:text-sm">
      {/* Keyed by status so each change fades in instead of snapping. */}
      <span key={save.status === "unsaved" ? "saving" : save.status} className="fade-in inline-flex">
        {content}
      </span>
    </div>
  );
}
