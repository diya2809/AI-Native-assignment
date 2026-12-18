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
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Documents</h1>
            <p className="mt-1 text-sm text-slate-600">
              Welcome back, {firstName}. Create a document, import a file, or open one shared with you.
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <ImportButton />
            <NewDocumentButton />
          </div>
        </div>

        <section aria-labelledby="owned-heading" className="mt-10">
          <SectionHeading id="owned-heading" title="My documents" count={owned.length}>
            Documents you own. Only you can share, rename or delete them.
          </SectionHeading>
          <DocumentList
            label="My documents"
            documents={owned.map(toRow)}
            empty={
              <EmptyState title="You haven’t created any documents yet">
                Start a blank document, or import a .docx, .md or .txt file to keep its headings and lists.
                <div className="mt-4 flex justify-center">
                  <NewDocumentButton label="Create your first document" />
                </div>
              </EmptyState>
            }
          />
        </section>

        <section aria-labelledby="shared-heading" className="mt-10">
          <SectionHeading id="shared-heading" title="Shared with me" count={shared.length}>
            Documents other people own and have shared with you. Your role decides whether you can edit.
          </SectionHeading>
          <DocumentList
            label="Shared with me"
            documents={shared.map(toRow)}
            empty={
              <EmptyState title="Nothing has been shared with you yet">
                When someone shares a document with {user.email}, it shows up here. To try it, open one of your documents,
                choose Share and add another demo account, then use Switch account in the menu at the top right.
              </EmptyState>
            }
          />
        </section>
      </main>
    </>
  );
}

function SectionHeading({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <h2 id={id} className="flex items-center gap-2 text-base font-semibold text-slate-900">
        {title}
        <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-medium text-slate-600">
          <span className="sr-only">(</span>
          {count}
          <span className="sr-only"> {count === 1 ? "document" : "documents"})</span>
        </span>
      </h2>
      <p className="mt-0.5 text-sm text-slate-500">{children}</p>
    </div>
  );
}

function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <p className="font-medium text-slate-900">{title}</p>
      <div className="mx-auto mt-1 max-w-md text-sm text-slate-600">{children}</div>
    </div>
  );
}
