/**
 * Import limits shared by the browser (early, friendly checks) and the server (the real
 * enforcement). Kept free of server-only imports so the client component can use it.
 */

/**
 * 4 MB keeps a single upload comfortably below the request body limits of the
 * serverless function the app is deployed on, multipart overhead included.
 */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

export type ImportFormat = "docx" | "markdown" | "text";

const FORMAT_BY_EXTENSION: Record<string, ImportFormat> = {
  docx: "docx",
  md: "markdown",
  markdown: "markdown",
  txt: "text",
};

/** Value for the file input's `accept` attribute. */
export const IMPORT_ACCEPT = ".docx,.md,.markdown,.txt";

/** Shown next to the import button so people know what will work before they try. */
export const IMPORT_HELP_TEXT = ".docx, .md, .txt · up to 4 MB";

/** Lower-cased extension without the dot, or "" when the name has none. */
export function fileExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function formatForFileName(fileName: string): ImportFormat | null {
  return FORMAT_BY_EXTENSION[fileExtension(fileName)] ?? null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;
}
