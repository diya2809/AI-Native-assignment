"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError, Badge, Button, Dialog } from "@/components/ui";
import RelativeTime from "./RelativeTime";

/** What the dashboard needs per row; dates travel as ISO strings across the server/client boundary. */
export type DashboardDocument = {
  id: string;
  title: string;
  updatedAt: string;
  ownerName: string;
  role: "owner" | "editor" | "viewer";
};

const ROLE_LABEL = { owner: "Owner", editor: "Editor", viewer: "Viewer" } as const;

export default function DocumentList({
  documents,
  label,
  empty,
}: {
  documents: DashboardDocument[];
  label: string;
  empty: string;
}) {
  const [pendingDelete, setPendingDelete] = useState<DashboardDocument | null>(null);

  if (documents.length === 0) {
    return <p className="rounded-xl border border-dashed border-line-strong px-5 py-6 text-muted">{empty}</p>;
  }

  return (
    <>
      <ul aria-label={label} className="space-y-2">
        {documents.map((doc) => (
          <DocumentRow key={doc.id} doc={doc} onDelete={() => setPendingDelete(doc)} />
        ))}
      </ul>
      <DeleteDialog doc={pendingDelete} onClose={() => setPendingDelete(null)} />
    </>
  );
}

function DocumentRow({ doc, onDelete }: { doc: DashboardDocument; onDelete: () => void }) {
  const owned = doc.role === "owner";
  const title = doc.title || "Untitled document";
  return (
    // The whole row is clickable through the title link's ::after overlay, while the delete
    // button sits above it, so there is exactly one link per row for screen readers.
    <li className="group relative flex items-center gap-4 rounded-xl border border-line bg-surface px-5 py-4 transition-[border-color,background-color] duration-300 ease-(--ease-smooth) hover:border-line-strong hover:bg-tint/40 has-[a:focus-visible]:border-ink">
      <div className="min-w-0 flex-1">
        <Link
          href={`/docs/${doc.id}`}
          className="block truncate text-[16px] font-medium text-ink after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none"
        >
          {title}
        </Link>
        <p className="mt-1 truncate text-sm text-muted">
          {!owned && (
            <>
              Owned by {doc.ownerName}
              <span aria-hidden="true"> · </span>
            </>
          )}
          <RelativeTime iso={doc.updatedAt} prefix="Edited " />
        </p>
      </div>
      {owned ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onDelete}
          className="relative z-10 -mr-2 px-2 text-muted hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:group-has-[a:focus-visible]:opacity-100"
          aria-label={`Delete “${title}”`}
          title="Delete"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
            <path
              d="M4 6h12M8 6V4.5A1 1 0 0 1 9 3.5h2a1 1 0 0 1 1 1V6m-6 0 .7 9.1a1.5 1.5 0 0 0 1.5 1.4h3.6a1.5 1.5 0 0 0 1.5-1.4L14 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Button>
      ) : (
        <Badge tone={doc.role}>{ROLE_LABEL[doc.role]}</Badge>
      )}
    </li>
  );
}

function DeleteDialog({ doc, onClose }: { doc: DashboardDocument | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    setError(null);
    onClose();
  }

  async function confirm() {
    if (!doc) return;
    setPending(true);
    setError(null);
    try {
      await api(`/api/documents/${doc.id}`, { method: "DELETE" });
      setPending(false);
      onClose();
      router.refresh();
    } catch (err) {
      // A 404 means it is already gone (deleted in another tab), which is what the user wanted.
      if (err instanceof ApiError && err.status === 404) {
        setPending(false);
        onClose();
        router.refresh();
        return;
      }
      setError(err instanceof ApiError ? err.message : "Couldn’t delete the document. Try again.");
      setPending(false);
    }
  }

  return (
    <Dialog open={doc !== null} onClose={close} title="Delete document?">
      <p className="text-muted">
        <span className="font-medium text-ink">“{doc?.title || "Untitled document"}”</span> will be deleted for you and
        everyone it’s shared with. This can’t be undone.
      </p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-8 flex justify-end gap-2">
        <Button onClick={close} disabled={pending}>
          Cancel
        </Button>
        <Button variant="danger" onClick={() => void confirm()} disabled={pending}>
          {pending ? "Deleting…" : "Delete"}
        </Button>
      </div>
    </Dialog>
  );
}
