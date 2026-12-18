"use client";

import { useEffect, useState } from "react";
import { ApiError, api } from "@/components/ui";
import type { DocNode } from "@/lib/documents/content";
import { Autosaver, type AutosaveState, type FailureKind } from "./autosave";

// Browsers cap the total body of keepalive requests at 64 KiB; above that the request is
// rejected outright, so large documents fall back to a normal request (best effort).
const KEEPALIVE_LIMIT_BYTES = 60_000;

function classify(error: unknown): { kind: FailureKind; message?: string } {
  if (error instanceof ApiError) {
    if (error.status === 409) return { kind: "conflict", message: error.message };
    if (error.status === 401) {
      return { kind: "fatal", message: "Your session has expired. Sign in again in another tab, then keep editing here." };
    }
    if (error.status >= 500 || error.status === 408 || error.status === 429) {
      return { kind: "retryable", message: "The server didn't respond. Retrying…" };
    }
    return { kind: "fatal", message: error.message };
  }
  // fetch() rejects with a TypeError when the network is down.
  return { kind: "retryable", message: "You appear to be offline. Retrying…" };
}

export type Autosave = {
  state: AutosaveState;
  markChanged: () => void;
  flush: () => void;
  retryNow: () => void;
  reset: (version: number) => void;
};

/**
 * Saves the document in the background while the user types. `getContent` is read only
 * when a save actually starts, so typing doesn't serialize the document on every key.
 */
export function useAutosave({
  documentId,
  initialVersion,
  enabled,
  getContent,
}: {
  documentId: string;
  initialVersion: number;
  enabled: boolean;
  getContent: () => DocNode | null;
}): Autosave {
  const [state, setState] = useState<AutosaveState>({ status: "saved", version: initialVersion });
  const [saver] = useState(
    () =>
      new Autosaver<DocNode | null>({
        initialVersion,
        // Replaced by the effect below before any save can run.
        getContent: () => null,
        classify,
        onChange: setState,
        save: async (content, baseVersion, { keepalive }) => {
          if (!content) throw new ApiError(400, "not_ready", "The editor isn't ready yet.");
          const body = JSON.stringify({ content, baseVersion });
          const small = new TextEncoder().encode(body).length < KEEPALIVE_LIMIT_BYTES;
          return api<{ version: number }>(`/api/documents/${documentId}`, {
            method: "PATCH",
            body,
            keepalive: keepalive && small,
          });
        },
        fetchLatest: () => api<{ content: DocNode; version: number }>(`/api/documents/${documentId}`, { cache: "no-store" }),
      }),
  );

  useEffect(() => {
    saver.setContentSource(getContent);
  }, [saver, getContent]);

  useEffect(() => () => saver.dispose(), [saver]);

  useEffect(() => {
    if (!enabled) return;

    // Leaving the tab or closing the page: send whatever is pending right away. keepalive
    // lets the request outlive the page; pagehide covers mobile Safari, which doesn't
    // reliably fire beforeunload/unload.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saver.flush({ keepalive: true });
    };
    const onPageHide = () => saver.flush({ keepalive: true });
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!saver.hasUnsavedChanges()) return;
      saver.flush({ keepalive: true });
      event.preventDefault();
      // Older browsers still need returnValue set to show the prompt.
      event.returnValue = "";
    };
    const onOnline = () => saver.retryNow();
    const onKeyDown = (event: KeyboardEvent) => {
      // Cmd/Ctrl+S saves instead of opening the browser's "Save page" dialog.
      // Shift is excluded because Cmd/Ctrl+Shift+S is strikethrough in the editor.
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saver.flush();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("online", onOnline);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [enabled, saver]);

  const [actions] = useState(() => ({
    markChanged: () => saver.markChanged(),
    flush: () => saver.flush(),
    retryNow: () => saver.retryNow(),
    reset: (version: number) => saver.reset(version),
  }));

  return { state, ...actions };
}
