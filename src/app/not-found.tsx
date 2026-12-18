import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found" };

// The API answers "not found" both for missing documents and for ones you can't open, so ids
// can't be probed. This page keeps that promise and offers the likely fixes for either case.
export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-blue-600">404</p>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">Document not found or you don’t have access</h1>
        <p className="mt-2 text-sm text-slate-600">
          It may have been deleted, or it hasn’t been shared with the account you’re signed in as. Ask the owner to share
          it with you, or sign in as the person it was shared with (Switch account, in the menu on your documents page).
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            Back to documents
          </Link>
        </div>
      </div>
    </main>
  );
}
