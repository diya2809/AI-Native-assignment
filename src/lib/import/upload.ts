import "server-only";
import { HttpError } from "@/lib/http";
import { MAX_IMPORT_BYTES } from "./limits";
import { fileTooLarge } from "./convert";

/** Room for the multipart boundary and part headers around the file itself. */
const MULTIPART_OVERHEAD = 64 * 1024;
const MAX_BODY_BYTES = MAX_IMPORT_BYTES + MULTIPART_OVERHEAD;

export type ImportUpload = { fileName: string; bytes: Uint8Array };

/**
 * Reads a multipart upload with a hard size cap. `request.formData()` alone would buffer
 * whatever the client sends, so the body is read as a stream and abandoned as soon as it
 * passes the limit. A declared Content-Length over the limit is refused before reading.
 */
export async function readImportUpload(request: Request): Promise<ImportUpload> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "unsupported_media_type", "Upload the file as multipart/form-data in a field named \"file\".");
  }

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw fileTooLarge();

  const body = await readCapped(request, MAX_BODY_BYTES);

  let form: FormData;
  try {
    form = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new HttpError(400, "invalid_upload", "The upload was malformed. Please try again.");
  }

  const file = form.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "missing_file", "Choose a file to import.");
  if (file.size > MAX_IMPORT_BYTES) throw fileTooLarge(file.size);

  return { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function readCapped(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) throw new HttpError(400, "missing_file", "Choose a file to import.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw fileTooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
