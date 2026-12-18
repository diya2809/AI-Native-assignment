"use client";

import { useEffect, useState } from "react";

/**
 * Shown once after an import, listing what the importer couldn't carry over
 * (images, tables flattened, HTML shown as text). The query string is cleared right away
 * so a refresh or a shared link doesn't show it again.
 */
export default function ImportNotice({ warnings }: { warnings: string[] }) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("imported")) {
      url.searchParams.delete("imported");
      url.searchParams.delete("warnings");
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, []);

  if (!open) return null;
  return (
    <div
      role="status"
      className="rise-in mx-4 mt-4 flex items-start justify-between gap-3 rounded-xl border border-line bg-tint px-4 py-3 text-sm text-ink sm:mx-0 sm:mt-6"
    >
      <div className="min-w-0">
        <p>File imported. It&apos;s now an editable document.</p>
        {warnings.length > 0 && (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-muted marker:text-faint">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="-my-1 -mr-2 shrink-0 rounded-lg p-1.5 text-muted transition-colors duration-200 ease-(--ease-smooth) hover:bg-surface hover:text-ink"
        aria-label="Dismiss import notice"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
