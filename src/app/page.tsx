import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import DocumentList, { type DashboardDocument } from "@/components/dashboard/DocumentList";
import NewDocumentButton from "@/components/dashboard/NewDocumentButton";
import ImportButton from "@/components/import/ImportButton";
import { requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listDocuments, type DocumentSummary } from "@/lib/documents/service";

export const metadata: Metadata = { title: "Documents" };

const toRow = (doc: DocumentSummary): DashboardDocument => ({
  id: doc.id,
  title: doc.title,
  updatedAt: new Date(doc.updatedAt).toISOString(),
  ownerName: doc.ownerName,
  role: doc.role,
});

export default async function DashboardPage() {
  const user = await requirePageUser();
  const { owned, shared } = await listDocuments(await getDb(), user.id);
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-28 pt-14 sm:px-8 sm:pt-20">
        <div className="rise-in">
          <p className="text-[15px] text-muted">Welcome back, {firstName}</p>
          <h1 className="mt-1 font-display text-5xl leading-tight tracking-tight sm:text-6xl">Documents</h1>
          <div className="mt-8 flex flex-wrap items-start gap-3">
            <NewDocumentButton />
            <ImportButton />
          </div>
        </div>

        <section aria-labelledby="owned-heading" className="rise-in mt-16 [animation-delay:80ms]">
          <SectionHeading id="owned-heading" title="My documents" count={owned.length} />
          <DocumentList label="My documents" documents={owned.map(toRow)} empty="Nothing here yet." />
        </section>

        <section aria-labelledby="shared-heading" className="rise-in mt-14 [animation-delay:160ms]">
          <SectionHeading id="shared-heading" title="Shared with me" count={shared.length} />
          <DocumentList label="Shared with me" documents={shared.map(toRow)} empty="Nothing shared with you yet." />
        </section>
      </main>
    </>
  );
}

function SectionHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 id={id} className="mb-4 flex items-baseline gap-2 text-[15px] font-medium text-ink">
      {title}
      <span className="text-sm font-normal text-faint">
        <span className="sr-only">(</span>
        {count}
        <span className="sr-only"> {count === 1 ? "document" : "documents"})</span>
      </span>
    </h2>
  );
}
