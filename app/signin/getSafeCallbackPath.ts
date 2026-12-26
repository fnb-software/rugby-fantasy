// Turns the `callbackUrl` query parameter into a path on this site, or "/".
// Accepts a path ("/2027/top14") and an absolute URL on `siteHost`, which
// Auth.js sends from /api/auth/signin.
export function getSafeCallbackPath(
  callbackUrl: unknown,
  siteHost: string | null,
): string {
  // a repeated parameter arrives as an array
  if (typeof callbackUrl !== "string") return "/";
  // browsers drop tabs and newlines and read "\" as "/", so "/\t/host" leaves the site
  if (/[\s\\\u0000-\u001f\u007f-\u009f]/.test(callbackUrl)) return "/";

  const url = /^\/(?!\/)/.test(callbackUrl)
    ? new URL(callbackUrl, "http://placeholder.invalid")
    : parseSiteUrl(callbackUrl, siteHost);
  // dot segments can leave a path starting with "//", as in "/.//host"
  if (!url || url.pathname.startsWith("//")) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}

function parseSiteUrl(value: string, siteHost: string | null): URL | null {
  if (!siteHost || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    const site = new URL(`${url.protocol}//${siteHost}`);
    return url.host === site.host ? url : null;
  } catch {
    return null;
  }
}
