import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listOtherUsers } from "@/lib/documents/service";
import { route } from "@/lib/http";

// Workspace directory for the share picker. Fine for an internal tool with a known team.
export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json({ users: await listOtherUsers(await getDb(), user.id) });
});
