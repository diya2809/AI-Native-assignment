"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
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
  empty: ReactNode;
}) {
  const [pendingDelete, setPendingDelete] = useState<DashboardDocument | null>(null);

  if (documents.length === 0) return <>{empty}</>;

  return (
    <>
      <ul aria-label={label} className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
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
  return (
    // The whole row is clickable through the title link's ::after overlay, while the delete
    // button sits above it, so there is exactly one link per row for screen readers.
    <li className="relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 sm:px-5">
      <DocIcon shared={!owned} />
      <div className="min-w-0 flex-1">
        <Link
          href={`/docs/${doc.id}`}
          className="block truncate font-medium text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-blue-700 focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue-600"
        >
          {doc.title || "Untitled document"}
        </Link>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          {!owned && (
            <>
              Owned by <span className="font-medium text-slate-700">{doc.ownerName}</span>
              <span aria-hidden="true"> · </span>
            </>
          )}
          <RelativeTime iso={doc.updatedAt} prefix="Edited " />
        </p>
      </div>
      <Badge tone={doc.role}>{ROLE_LABEL[doc.role]}</Badge>
      {owned && (
        <Button
          variant="ghost"
          onClick={onDelete}
          className="relative z-10 -mr-1 px-2 text-slate-500 hover:text-red-700"
          aria-label={`Delete “${doc.title || "Untitled document"}”`}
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
      <p className="text-sm text-slate-600">
        <span className="font-medium text-slate-900">“{doc?.title || "Untitled document"}”</span> will be deleted for you and
        everyone it’s shared with. This can’t be undone.
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={close} disabled={pending}>
          Cancel
        </Button>
        <Button
          onClick={() => void confirm()}
          disabled={pending}
          className="bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300"
        >
          {pending ? "Deleting…" : "Delete"}
        </Button>
      </div>
    </Dialog>
  );
}

function DocIcon({ shared }: { shared: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${shared ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-blue-600"}`}
    >
      <svg viewBox="0 0 20 20" className="h-5 w-5">
        <path
          d="M5.5 2.5h6l3.5 3.5v10a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M7 10h6M7 13h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}
