import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found" };

// The API answers "not found" both for missing documents and for ones you can't open, so ids
// can't be probed. This page keeps that promise by never saying which of the two it is.
export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="rise-in w-full max-w-lg text-center">
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
          Document not found or you don’t have access
        </h1>
        <Link
          href="/"
          className="mt-10 inline-flex h-10 items-center justify-center rounded-xl bg-ink px-5 text-[15px] font-medium text-white transition-colors duration-200 ease-(--ease-smooth) hover:bg-ink-hover"
        >
          Back to documents
        </Link>
      </div>
    </main>
  );
}
