import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";

const body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password.").max(200),
});

export const POST = route(async (request: Request) => {
  const { email, password } = body.parse(await readJson(request));
  const db = await getDb();
  const { rows } = await db.query<{ id: string; name: string; password_hash: string }>(
    "select id, name, password_hash from users where email = $1",
    [email],
  );
  const user = rows[0];
  // Same message for unknown email and wrong password, so accounts can't be enumerated.
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw new HttpError(401, "invalid_credentials", "Email or password is incorrect.");
  }
  await createSession(user.id);
  return NextResponse.json({ user: { id: user.id, name: user.name, email } });
});
