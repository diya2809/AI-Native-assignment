import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { documentContentSchema, titleSchema } from "@/lib/documents/content";
import { createDocument, listDocuments } from "@/lib/documents/service";
import { readJson, route } from "@/lib/http";

export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json(await listDocuments(await getDb(), user.id));
});

const createBody = z.object({ title: titleSchema.optional(), content: documentContentSchema.optional() });

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  const input = createBody.parse(await readJson(request));
  const doc = await createDocument(await getDb(), user.id, input);
  return NextResponse.json(doc, { status: 201 });
});
