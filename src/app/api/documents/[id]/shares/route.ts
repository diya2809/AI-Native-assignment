import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listShares, shareDocument } from "@/lib/documents/service";
import { readJson, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json({ shares: await listShares(await getDb(), user.id, id) });
});

const shareBody = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  role: z.enum(["viewer", "editor"]),
});

export const POST = route(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { email, role } = shareBody.parse(await readJson(request));
  return NextResponse.json({ share: await shareDocument(await getDb(), user.id, id, email, role) }, { status: 201 });
});
