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
      className="mx-4 mt-4 flex items-start justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 sm:mx-0 sm:mt-6"
    >
      <div>
        <p className="font-medium">File imported. It&apos;s now an editable document.</p>
        {warnings.length > 0 && (
          <ul className="mt-1 list-disc pl-5 text-blue-800">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="rounded p-1 text-blue-700 hover:bg-blue-100"
        aria-label="Dismiss import notice"
      >
        ✕
      </button>
    </div>
  );
}
