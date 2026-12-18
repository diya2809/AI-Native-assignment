"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, Button, api } from "@/components/ui";
import type { DocNode } from "@/lib/documents/content";
import type { Role } from "@/lib/documents/service";
import { editorExtensions } from "@/lib/editor/extensions";
import { DocumentContext, type DocumentContextValue } from "./DocumentContext";
import { EditorToolbar } from "./EditorToolbar";
import { useAutosave } from "./useAutosave";
import "./editor.css";

export type EditorDocument = {
  id: string;
  title: string;
  content: DocNode;
  version: number;
  role: Role;
  ownerName: string;
};

// Built once: useEditor compares option references on every render and reconfigures the
// editor when they differ, so these must not be recreated per render. The placeholder is
// browser-only polish, which is why it isn't in the shared (server + client) extension list.
const extensions = [...editorExtensions, Placeholder.configure({ placeholder: "Start writing…" })];

/**
 * The document page's client side. `header` is the server-rendered AppHeader; it sits
 * inside this provider so the title/save-status controls in it can read the same state.
 */
export default function DocumentEditor({
  doc,
  header,
  notice,
}: {
  doc: EditorDocument;
  header: ReactNode;
  notice?: ReactNode;
}) {
  const canEdit = doc.role === "owner" || doc.role === "editor";
  const [title, setTitle] = useState(doc.title);
  const [linkOpen, setLinkOpen] = useState(false);
  const editorRef = useRef<Editor | null>(null);

  const autosave = useAutosave({
    documentId: doc.id,
    initialVersion: doc.version,
    enabled: canEdit,
    getContent: () => (editorRef.current?.getJSON() as DocNode | undefined) ?? null,
  });

  const editorProps = useMemo(
    () => ({
      attributes: {
        class: "doc-prose",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Document content",
        ...(canEdit ? {} : { "aria-readonly": "true" }),
      },
    }),
    [canEdit],
  );

  const editor = useEditor({
    extensions,
    content: doc.content,
    editable: canEdit,
    // The page is server-rendered; creating the editor during SSR would cause a hydration mismatch.
    immediatelyRender: false,
    editorProps,
    onUpdate: () => autosave.markChanged(),
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    document.title = `${title} · Ajaia Docs`;
  }, [title]);

  const context = useMemo<DocumentContextValue>(
    () => ({
      documentId: doc.id,
      role: doc.role,
      canEdit,
      ownerName: doc.ownerName,
      title,
      setTitle,
      save: autosave.state,
      retrySave: autosave.retryNow,
    }),
    [doc.id, doc.role, doc.ownerName, canEdit, title, autosave.state, autosave.retryNow],
  );

  return (
    <DocumentContext.Provider value={context}>
      <div className="flex min-h-full flex-1 flex-col bg-slate-50 text-slate-900">
        {header}

        {canEdit && editor && (
          // AppHeader is sticky at the top (h-14); the toolbar sticks right under it.
          <div className="sticky top-14 z-20 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
            <div className="mx-auto max-w-[816px]">
              <EditorToolbar editor={editor} linkOpen={linkOpen} onLinkOpenChange={setLinkOpen} />
            </div>
          </div>
        )}

        <main className="flex-1 px-0 pb-16 sm:px-6">
          <div className="mx-auto max-w-[816px]">
            {notice}
            <Banners
              canEdit={canEdit}
              ownerName={doc.ownerName}
              editor={editor}
              documentId={doc.id}
              autosave={autosave}
              onReloaded={(latest) => setTitle(latest.title)}
            />

            <article
              className="mt-0 min-h-[70vh] bg-white px-6 py-10 shadow-sm ring-1 ring-slate-200 sm:mt-6 sm:min-h-[1056px] sm:rounded-sm sm:px-[72px] sm:py-[72px]"
              onKeyDown={(e) => {
                if (canEdit && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
                  e.preventDefault();
                  setLinkOpen(true);
                }
              }}
            >
              {editor ? (
                <EditorContent editor={editor} />
              ) : (
                <div aria-hidden="true" className="space-y-3 pt-1">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
                  <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                  <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
                </div>
              )}
            </article>
          </div>
        </main>
      </div>
    </DocumentContext.Provider>
  );
}

function Banners({
  canEdit,
  ownerName,
  editor,
  documentId,
  autosave,
  onReloaded,
}: {
  canEdit: boolean;
  ownerName: string;
  editor: Editor | null;
  documentId: string;
  autosave: ReturnType<typeof useAutosave>;
  onReloaded: (latest: { title: string }) => void;
}) {
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { status, message } = autosave.state;

  if (!canEdit) {
    return (
      <div role="note" className="mx-4 mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:mx-0 sm:mt-6">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400">
          <path
            d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6Z M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
        <p>
          You have view-only access. Ask {ownerName} for edit access.
        </p>
      </div>
    );
  }

  if (status === "conflict") {
    const reload = async () => {
      if (!editor) return;
      setReloading(true);
      setReloadError(null);
      try {
        const latest = await api<{ title: string; content: DocNode; version: number }>(`/api/documents/${documentId}`);
        // emitUpdate: false — loading the server copy is not an edit, so it mustn't trigger a save.
        editor.commands.setContent(latest.content, { emitUpdate: false });
        autosave.reset(latest.version);
        onReloaded(latest);
      } catch (e) {
        setReloadError(e instanceof ApiError ? e.message : "Couldn't load the latest version. Check your connection and try again.");
      } finally {
        setReloading(false);
      }
    };
    const copy = async () => {
      if (!editor) return;
      try {
        await navigator.clipboard.writeText(editor.getText({ blockSeparator: "\n\n" }));
        setCopied(true);
      } catch {
        setReloadError("Couldn't copy to the clipboard. Select the text and copy it manually.");
      }
    };
    return (
      <div role="alert" className="mx-4 mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:mx-0 sm:mt-6">
        <p className="font-medium">This document changed elsewhere.</p>
        <p className="mt-0.5 text-amber-800">
          Someone saved a newer version, so your latest edits haven&apos;t been saved. Reloading shows their version and
          discards your unsaved edits; copy your text first if you want to keep it.
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={reload} disabled={reloading}>
            {reloading ? "Loading…" : "Reload latest"}
          </Button>
          <Button onClick={copy}>{copied ? "Copied" : "Copy my text"}</Button>
          {reloadError && <span className="text-red-700">{reloadError}</span>}
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className="mx-4 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:mx-0 sm:mt-6">
        <p className="flex-1">
          <span className="font-medium">Your latest changes weren&apos;t saved.</span> {message}
        </p>
        <Button onClick={autosave.flush}>Try again</Button>
      </div>
    );
  }

  return null;
}
