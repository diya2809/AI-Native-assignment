"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Keep the original error in the console: in production the message is replaced with a
    // generic one, and the digest is what ties this screen back to the server log entry.
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div role="alert" className="rise-in w-full max-w-lg text-center">
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">Something went wrong</h1>
        <p className="mt-3 text-muted">Anything already saved is safe.</p>
        <div className="mt-10 flex flex-col items-center gap-4">
          <Button variant="primary" onClick={() => retry()}>
            Try again
          </Button>
          <Link
            href="/"
            className="text-sm text-muted underline decoration-line-strong underline-offset-4 transition-colors duration-200 hover:text-ink hover:decoration-ink"
          >
            Back to documents
          </Link>
        </div>
        {digest && <p className="mt-10 font-mono text-xs text-faint">Reference: {digest}</p>}
      </div>
    </main>
  );
}
