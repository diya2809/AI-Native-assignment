import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";

const body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password.").max(200),
});

// Unknown emails are checked against this hash so they take as long as a wrong password,
// which keeps response time from revealing which accounts exist.
const dummyHash = hashPassword("not-a-real-password");

// Per-email failure limiter. It lives in memory, so on a serverless host it is per instance:
// a speed bump against password guessing, not a substitute for a shared store.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; resetAt: number }>();

function checkLimit(email: string) {
  const entry = failures.get(email);
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES) {
    const minutes = Math.ceil((entry.resetAt - Date.now()) / 60_000);
    throw new HttpError(429, "too_many_attempts", `Too many sign-in attempts. Try again in ${minutes} min.`);
  }
}

function recordFailure(email: string) {
  const now = Date.now();
  if (failures.size > 10_000) for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  const entry = failures.get(email);
  if (!entry || entry.resetAt <= now) failures.set(email, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}

export const POST = route(async (request: Request) => {
  const { email, password } = body.parse(await readJson(request));
  checkLimit(email);
  const db = await getDb();
  const { rows } = await db.query<{ id: string; name: string; password_hash: string }>(
    "select id, name, password_hash from users where email = $1",
    [email],
  );
  const user = rows[0];
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyHash));
  // Same message for unknown email and wrong password, so accounts can't be enumerated.
  if (!user || !ok) {
    recordFailure(email);
    throw new HttpError(401, "invalid_credentials", "Email or password is incorrect.");
  }
  failures.delete(email);
  await createSession(user.id);
  return NextResponse.json({ user: { id: user.id, name: user.name, email } });
});
