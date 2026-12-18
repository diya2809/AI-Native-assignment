"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { api, ApiError, Button } from "@/components/ui";
import { IMPORT_ACCEPT, IMPORT_HELP_TEXT, MAX_IMPORT_BYTES, formatBytes, formatForFileName } from "@/lib/import/limits";

type ImportResponse = { id: string; title: string; warnings: string[] };

/**
 * "Import file" button: picks a .docx, .md or .txt file and turns it into a new document.
 * The type and size checks here only save a pointless upload; the server repeats every
 * check, and its messages are shown as-is because they're written for people.
 */
export default function ImportButton() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again (after fixing it) still fires a change event.
    event.target.value = "";
    if (!file) return;

    setError(null);
    if (!formatForFileName(file.name)) {
      setError(`“${file.name}” can’t be imported. Choose a .docx, .md or .txt file.`);
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`“${file.name}” is ${formatBytes(file.size)}. Files up to ${formatBytes(MAX_IMPORT_BYTES)} can be imported.`);
      return;
    }
    if (file.size === 0) {
      setError(`“${file.name}” is empty.`);
      return;
    }

    setPending(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const { id, warnings } = await api<ImportResponse>("/api/import", { method: "POST", body: form });
      const params = new URLSearchParams({ imported: "1" });
      if (warnings.length) params.set("warnings", warnings.join("\n"));
      router.push(`/docs/${id}?${params}`);
      // Stay "pending" until the editor route takes over, so a second click can't import twice.
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={inputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        className="hidden"
        onChange={(e) => void onFileChosen(e)}
        tabIndex={-1}
        aria-hidden="true"
      />
      <Button
        onClick={() => inputRef.current?.click()}
        disabled={pending}
        aria-describedby={helpId}
        title={`Import a file as a new document (${IMPORT_HELP_TEXT})`}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
          <path
            d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 12v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {pending ? "Importing…" : "Import file"}
      </Button>
      <p id={helpId} className="text-xs text-slate-500">
        {IMPORT_HELP_TEXT}
      </p>
      {error && (
        <p role="alert" className="max-w-xs text-right text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    // A 413 can come from the hosting platform before the app sees the request, without our JSON body.
    if (err.status === 413 && err.code === "unknown") return `That file is too large. Files up to ${formatBytes(MAX_IMPORT_BYTES)} can be imported.`;
    if (err.status === 401) return "Your session has ended. Sign in again to import files.";
    return err.message;
  }
  return "Couldn’t import the file. Check your connection and try again.";
}
