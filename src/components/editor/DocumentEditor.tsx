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
    document.title = `${title} · DocFlow`;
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
      <div className="flex min-h-full flex-1 flex-col bg-paper text-ink">
        {header}

        {canEdit && editor && (
          // Sticks right under AppHeader (h-14). The strip around the pill lets clicks through.
          <div className="pointer-events-none sticky top-14 z-20 px-4 pt-3">
            <div className="pointer-events-auto mx-auto w-fit max-w-full">
              <EditorToolbar editor={editor} linkOpen={linkOpen} onLinkOpenChange={setLinkOpen} />
            </div>
          </div>
        )}

        <main className="flex-1 px-0 pb-24 sm:px-6">
          <div className="mx-auto max-w-[720px]">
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
              className="rise-in mt-4 min-h-[70vh] border-y border-line bg-surface px-6 py-12 sm:mt-6 sm:rounded-2xl sm:border sm:px-16 sm:py-16"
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
                <div aria-hidden="true" className="space-y-4 pt-1">
                  <div className="h-4 w-3/4 animate-pulse rounded-full bg-tint" />
                  <div className="h-4 w-full animate-pulse rounded-full bg-tint" />
                  <div className="h-4 w-5/6 animate-pulse rounded-full bg-tint" />
                </div>
              )}
            </article>
          </div>
        </main>
      </div>
    </DocumentContext.Provider>
  );
}

const banner =
  "rise-in mx-4 mt-4 flex items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm sm:mx-0 sm:mt-6";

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
      <div role="note" className={`${banner} text-muted`}>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-faint">
          <path
            d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6Z M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
        <p>You have view-only access. Ask {ownerName} for edit access.</p>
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
      <div role="alert" className={`${banner} flex-wrap`}>
        <p className="min-w-0 flex-1">
          <span className="text-danger">Someone saved a newer version.</span>{" "}
          <span className="text-muted">Reloading discards your unsaved edits, so copy them first if you need them.</span>
        </p>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={copy}>
            {copied ? "Copied" : "Copy my text"}
          </Button>
          <Button size="sm" onClick={reload} disabled={reloading}>
            {reloading ? "Loading…" : "Reload latest"}
          </Button>
        </div>
        {reloadError && <p className="w-full text-danger">{reloadError}</p>}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className={`${banner} flex-wrap`}>
        <p className="min-w-0 flex-1">
          <span className="text-danger">Your latest changes weren&apos;t saved.</span>{" "}
          <span className="text-muted">{message}</span>
        </p>
        <Button size="sm" onClick={autosave.flush}>
          Try again
        </Button>
      </div>
    );
  }

  return null;
}
