"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError, Button } from "@/components/ui";

export default function NewDocumentButton() {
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
    <div className="flex flex-col items-start gap-2">
      <Button variant="primary" onClick={() => void create()} disabled={pending}>
        {pending ? "Creating…" : "New document"}
      </Button>
      {error && (
        <p role="alert" className="max-w-xs text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
