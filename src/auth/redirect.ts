/**
 * Where to go after logging in: the page the user was sent away from,
 * carried in `/login?next=...`.
 *
 * Only paths inside this app are accepted. Otherwise a link like
 * `/login?next=https://evil.test` would log the user in on our page and
 * then hand them to someone else's (an "open redirect", used for phishing).
 */

export const HOME = "/";
export const LOGIN_PATH = "/login";

export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return HOME;
  // "//evil.test" and "/\evil.test" are read by browsers as another site.
  if (next.startsWith("//") || next.startsWith("/\\")) return HOME;
  // Control characters (tabs, newlines) are stripped by URL parsers and can
  // turn "/\t/evil.test" into "//evil.test".
  if (/[\u0000-\u001f\u007f]/.test(next)) return HOME;
  // Going "back" to the login page after logging in would loop.
  if (next === LOGIN_PATH || next.startsWith(`${LOGIN_PATH}?`) || next.startsWith(`${LOGIN_PATH}/`)) return HOME;
  return next;
}

/** The login URL that brings the user back to `path` (path + search) afterwards. */
export function loginUrl(path: string): string {
  const next = safeNext(path);
  return next === HOME ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(next)}`;
}
