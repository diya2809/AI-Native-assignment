"use client";

import { createContext, useContext } from "react";
import type { Role } from "@/lib/documents/service";
import type { AutosaveState } from "./autosave";

/**
 * Shared state for one open document. The header controls live inside AppHeader (which the
 * server page renders), so they can't receive props from the editor directly; they read
 * this context instead.
 */
export type DocumentContextValue = {
  documentId: string;
  role: Role;
  canEdit: boolean;
  ownerName: string;
  title: string;
  setTitle: (title: string) => void;
  save: AutosaveState;
  retrySave: () => void;
};

export const DocumentContext = createContext<DocumentContextValue | null>(null);

export function useDocument(): DocumentContextValue {
  const value = useContext(DocumentContext);
  if (!value) throw new Error("useDocument must be used inside <DocumentEditor>");
  return value;
}
