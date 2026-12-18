"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError, Button } from "@/components/ui";

export default function NewDocumentButton({ label = "New document" }: { label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setPending(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/documents", { method: "POST", body: "{}" });
      router.push(`/docs/${id}`);
      // Stay "pending" until the editor route takes over, so a second click can't create a duplicate.
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn’t create the document. Try again.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="primary" onClick={() => void create()} disabled={pending}>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
          <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {pending ? "Creating…" : label}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
