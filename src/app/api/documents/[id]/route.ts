import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { documentContentSchema, titleSchema } from "@/lib/documents/content";
import { deleteDocument, getDocument, renameDocument, saveContent } from "@/lib/documents/service";
import { HttpError, readJson, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json(await getDocument(await getDb(), user.id, id));
});

// One endpoint, two independent intents: rename (title) and save (content + baseVersion).
const patchBody = z
  .object({
    title: titleSchema.optional(),
    content: documentContentSchema.optional(),
    baseVersion: z.number().int().positive().max(2_147_483_647).optional(),
  })
  .refine((b) => b.title !== undefined || b.content !== undefined, { message: "Nothing to update." })
  .refine((b) => b.content === undefined || b.baseVersion !== undefined, {
    message: "baseVersion is required when saving content.",
  });

export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const body = patchBody.parse(await readJson(request));
  const db = await getDb();
  const result: Record<string, unknown> = {};
  // Content first: if it conflicts (409), the rename hasn't happened yet either.
  if (body.content !== undefined) {
    if (body.baseVersion === undefined) throw new HttpError(400, "invalid_request", "baseVersion is required.");
    Object.assign(result, await saveContent(db, user.id, id, body.content, body.baseVersion));
  }
  if (body.title !== undefined) Object.assign(result, await renameDocument(db, user.id, id, body.title));
  return NextResponse.json(result);
});

export const DELETE = route(async (_request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  await deleteDocument(await getDb(), user.id, id);
  return new NextResponse(null, { status: 204 });
});
