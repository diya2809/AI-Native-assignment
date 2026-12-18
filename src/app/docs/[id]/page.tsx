import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import DocumentEditor from "@/components/editor/DocumentEditor";
import DocumentHeaderControls from "@/components/editor/DocumentHeaderControls";
import ImportNotice from "@/components/editor/ImportNotice";
import { getCurrentUser, requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getDocument } from "@/lib/documents/service";
import { HttpError } from "@/lib/http";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ imported?: string; warnings?: string }>;
};

// The tab shows the document's title from the first byte, not only after hydration.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return { title: "Document" };
  try {
    return { title: (await getDocument(await getDb(), user.id, id)).title };
  } catch {
    return { title: "Document not found" };
  }
}

export default async function DocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { imported, warnings } = await searchParams;
  // Warnings arrive in the URL from the import button; keep them short and plain text.
  const importWarnings = imported
    ? (warnings ?? "").split("\n").map((w) => w.trim().slice(0, 200)).filter(Boolean).slice(0, 5)
    : null;
  // A signed-out visitor following a shared link comes back here after signing in.
  const user = await requirePageUser(`/docs/${id}`);

  let doc;
  try {
    doc = await getDocument(await getDb(), user.id, id);
  } catch (error) {
    // No access and no such document look the same on purpose (see service.ts).
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }

  return (
    <DocumentEditor
      // Only what the editor needs crosses to the client.
      doc={{
        id: doc.id,
        title: doc.title,
        content: doc.content,
        version: doc.version,
        role: doc.role,
        ownerName: doc.ownerName,
      }}
      notice={importWarnings && <ImportNotice warnings={importWarnings} />}
      header={
        <AppHeader user={{ name: user.name, email: user.email }}>
          <DocumentHeaderControls />
        </AppHeader>
      }
    />
  );
}
