/**
 * Where to send someone after they sign in. Only same-origin relative paths are allowed:
 * "//evil.example" and "/\evil.example" are treated by browsers as other hosts, so taking
 * `next` at face value would turn the login page into an open redirect.
 */
export function safeNextPath(next: string | string[] | undefined): string {
  const value = Array.isArray(next) ? next[0] : next;
  if (!value || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  // Control characters (tabs, newlines) are stripped by URL parsers and can smuggle a "//".
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  // Sending a signed-in user back to the login page would just bounce them again.
  if (value === "/login" || value.startsWith("/login?") || value.startsWith("/login/")) return "/";
  return value;
}
