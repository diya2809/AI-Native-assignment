import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

/** An error that is safe to show to the client, with the HTTP status it maps to. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, "not_found", "Document not found.");
export const forbidden = (message = "You don't have permission to do that.") =>
  new HttpError(403, "forbidden", message);
export const unauthorized = () => new HttpError(401, "unauthorized", "Please sign in.");

export type ApiErrorBody = { error: { code: string; message: string; details?: unknown } };

/** Wraps a route handler so every failure becomes a consistent JSON error. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      if (args[0] instanceof Request) assertSameSite(args[0]);
      return await handler(...args);
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json<ApiErrorBody>(
          { error: { code: error.code, message: error.message, details: error.details } },
          { status: error.status },
        );
      }
      if (error instanceof ZodError) {
        return NextResponse.json<ApiErrorBody>(
          {
            error: {
              code: "invalid_request",
              message: error.issues[0]?.message ?? "Invalid request.",
              details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
            },
          },
          { status: 400 },
        );
      }
      console.error("Unhandled API error", error);
      return NextResponse.json<ApiErrorBody>(
        { error: { code: "internal", message: "Something went wrong. Please try again." } },
        { status: 500 },
      );
    }
  };
}

/** Largest JSON body any endpoint accepts: one document (1 MB) plus a little envelope. */
export const MAX_JSON_BYTES = 1_100_000;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for state-changing requests. Browsers send Sec-Fetch-Site on every request;
 * a request another site triggers says "cross-site", so it's refused before any work happens.
 * JSON endpoints additionally require an application/json body (see readJson), which a
 * cross-site HTML form can't produce without a CORS preflight that this API never grants.
 */
function assertSameSite(request: Request) {
  if (SAFE_METHODS.has(request.method)) return;
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    throw new HttpError(403, "cross_site_request", "Requests from other sites are not allowed.");
  }
}

/** Parses a JSON body with a size cap; malformed JSON is a 400, an oversized body a 413. */
export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, "unsupported_media_type", "Request body must be JSON (Content-Type: application/json).");
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) throw tooLarge();

  // Read the stream ourselves so a body without (or lying about) Content-Length is still capped.
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
}

const tooLarge = () => new HttpError(413, "payload_too_large", "Request body is too large (max about 1 MB).");
