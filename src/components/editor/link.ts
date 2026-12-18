/**
 * Turns what someone types into the link box into a safe href, or explains why not.
 * People type "example.com" far more often than "https://example.com", so a bare domain
 * gets https:// and a bare email address gets mailto:. Anything else must already be
 * http, https or mailto; the server enforces the same rule (isSafeHref in
 * lib/documents/content.ts), this just gives a friendlier message before a save fails.
 * It is a separate copy so the editor bundle doesn't pull in zod.
 */
export type LinkResult = { ok: true; href: string } | { ok: false; error: string };

const ALLOWED_PROTOCOLS = ["http:", "https:", "mailto:"];
const EMAIL_RE = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/;
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function normalizeLink(input: string): LinkResult {
  const value = input.trim();
  if (!value) return { ok: false, error: "Enter a link." };

  let candidate = value;
  if (EMAIL_RE.test(value)) candidate = `mailto:${value}`;
  else if (!HAS_SCHEME_RE.test(value)) candidate = `https://${value}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: "That doesn't look like a valid link." };
  }
  if (!ALLOWED_PROTOCOLS.includes(url.protocol)) {
    return { ok: false, error: "Links must start with http://, https:// or mailto:." };
  }
  if (url.protocol !== "mailto:" && !url.hostname.includes(".") && url.hostname !== "localhost") {
    return { ok: false, error: "That doesn't look like a valid link." };
  }
  return { ok: true, href: candidate };
}
