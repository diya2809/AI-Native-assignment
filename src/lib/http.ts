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

/** Parses a JSON body, turning malformed JSON into a 400 instead of a 500. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
}
