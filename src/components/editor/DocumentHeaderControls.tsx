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
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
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
      <h1 className="min-w-0 flex-1 truncate px-2 text-base font-medium text-slate-900" title={title}>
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
        maxLength={MAX_TITLE + 50 /* let people paste and trim, the check above explains the limit */}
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
        className="w-full min-w-0 max-w-md truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-medium text-slate-900 hover:border-slate-200 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:text-slate-500 aria-invalid:border-red-500"
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="absolute left-0 top-full z-40 mt-1 max-w-xs rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-800 shadow-sm"
        >
          {error} <span className="text-red-700/80">Press Esc to undo.</span>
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
      content = (
        <span className="flex items-center gap-1 text-slate-500" title={savedAt ? `Last saved at ${savedAt}` : "All changes saved"}>
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
            <path d="m5 10.5 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Saved
        </span>
      );
      break;
    case "unsaved":
    case "saving":
      content = (
        <span className="flex items-center gap-1.5 text-slate-500">
          <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-400" />
          Saving…
        </span>
      );
      break;
    case "offline":
      content = (
        <span className="flex items-center gap-1.5 text-amber-700" title={save.message}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Offline – retrying
          <button type="button" onClick={onRetry} className="hidden rounded px-1 font-medium underline sm:inline underline-offset-2 hover:bg-amber-50">
            Retry now
          </button>
        </span>
      );
      break;
    case "conflict":
      content = (
        <span className="flex items-center gap-1.5 font-medium text-red-700">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-600" />
          Conflict
        </span>
      );
      break;
    case "error":
      content = (
        <span className="flex items-center gap-1.5 font-medium text-red-700" title={save.message}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-600" />
          Not saved
        </span>
      );
      break;
  }
  return (
    <div role="status" aria-live="polite" className="shrink-0 whitespace-nowrap text-xs sm:text-sm">
      {content}
    </div>
  );
}
