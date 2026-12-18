import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { createDocument } from "@/lib/documents/service";
import { route } from "@/lib/http";
import { convertImport } from "@/lib/import/convert";
import { readImportUpload } from "@/lib/import/upload";

/**
 * POST /api/import (multipart, field "file") → 201 { id, title, warnings }
 * The session is checked before the body is read, so anonymous uploads are never parsed.
 */
export const POST = route(async (request: Request) => {
  const user = await requireUser();
  const { fileName, bytes } = await readImportUpload(request);
  const { title, content, warnings } = await convertImport(fileName, bytes);
  const { id } = await createDocument(await getDb(), user.id, { title, content });
  return NextResponse.json({ id, title, warnings }, { status: 201 });
});
