import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { unshareDocument } from "@/lib/documents/service";
import { route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string; userId: string }> };

export const DELETE = route(async (_request: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id, userId } = await params;
  await unshareDocument(await getDb(), user.id, id, userId);
  return new NextResponse(null, { status: 204 });
});
