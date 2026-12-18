import "server-only";
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { unauthorized } from "@/lib/http";

export const SESSION_COOKIE = "docflow_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type SessionUser = { id: string; email: string; name: string };

// Anything running on Amplify serves real users: no fallback secret, secure cookies only.
const isDeployed = () => Boolean(process.env.AMPLIFY_APP_NAME || process.env.AMPLIFY_DATABASE_HOST);

/**
 * Deployed: SESSION_SECRET is mandatory. Locally: a random per-process secret, so no secret
 * ever lives in source code (signing in again after a server restart is the only cost).
 */
function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (secret) {
    if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    return new TextEncoder().encode(secret);
  }
  if (isDeployed()) throw new Error("SESSION_SECRET must be set for a deployed environment");
  const g = globalThis as { __docflowDevSecret?: Uint8Array };
  g.__docflowDevSecret ??= randomBytes(32);
  return g.__docflowDevSecret;
}

export async function createSession(userId: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isDeployed(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The signed-in user, or null. The user row is re-read so a deleted account loses access at once. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], requiredClaims: ["sub", "exp"] });
    userId = payload.sub;
  } catch {
    return null;
  }
  if (!userId) return null;
  const db = await getDb();
  const { rows } = await db.query<SessionUser>("select id, email, name from users where id = $1", [userId]);
  return rows[0] ?? null;
}

/** For route handlers: throws a 401 HttpError when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}

/** For pages: redirects to /login when signed out, and back to `returnTo` after signing in. */
export async function requirePageUser(returnTo?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
  return user;
}
