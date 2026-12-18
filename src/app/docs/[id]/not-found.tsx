import Link from "next/link";

export default function DocumentNotFound() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-24">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-slate-900">Document not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          It may have been deleted, or it hasn&apos;t been shared with you. If you think you should have access, ask the
          document&apos;s owner to share it with your account.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Back to my documents
        </Link>
      </div>
    </main>
  );
}
