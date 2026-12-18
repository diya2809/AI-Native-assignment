import { describe, expect, it } from "vitest";
import { isSafeHref } from "@/lib/documents/content";
import { normalizeLink } from "./link";

describe("normalizeLink", () => {
  it.each([
    ["https://example.com/a?b=1", "https://example.com/a?b=1"],
    ["  http://example.com  ", "http://example.com"],
    ["example.com/docs", "https://example.com/docs"],
    ["ana@example.com", "mailto:ana@example.com"],
    ["mailto:ana@example.com", "mailto:ana@example.com"],
  ])("accepts %j as %j", (input, href) => {
    const result = normalizeLink(input);
    expect(result).toEqual({ ok: true, href });
    // Whatever the editor accepts, the server must accept too.
    expect(isSafeHref(href)).toBe(true);
  });

  it.each(["", "   ", "javascript:alert(1)", "data:text/html,hi", "ftp://example.com", "not a link", "http://"])(
    "rejects %j",
    (input) => {
      expect(normalizeLink(input).ok).toBe(false);
    },
  );
});
