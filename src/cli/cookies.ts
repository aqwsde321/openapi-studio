type Cookie = { name: string; value: string; domain: string; hostOnly: boolean; path: string; expires?: number };

/** RFC 6265 default-path: the request path up to (not including) its last "/". */
function defaultPath(url: URL): string {
  const path = url.pathname;
  if (!path.startsWith("/") || path.lastIndexOf("/") === 0) return "/";
  return path.slice(0, path.lastIndexOf("/"));
}

function domainMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith("/") || requestPath[cookiePath.length] === "/";
}

/**
 * Cookies kept for one CLI run, as a browser would: scoped by host (not port), Domain and Path,
 * and dropped when Max-Age or Expires says so. Secure, SameSite and public-suffix rules are not
 * applied: the CLI only talks to allowed development hosts.
 */
export class CookieJar {
  private cookies: Cookie[] = [];

  store(url: URL, setCookies: string[], now = Date.now()): void {
    const host = url.hostname.toLowerCase();
    for (const line of setCookies) {
      const [pair, ...attributes] = line.split(";");
      const separator = pair.indexOf("=");
      if (separator < 0) continue;
      const name = pair.slice(0, separator).trim();
      if (!name) continue;
      const cookie: Cookie = { name, value: pair.slice(separator + 1).trim(), domain: host, hostOnly: true, path: defaultPath(url) };
      let maxAge: number | undefined,
        expires: number | undefined,
        foreign = false;
      for (const attribute of attributes) {
        const index = attribute.indexOf("=");
        const key = (index < 0 ? attribute : attribute.slice(0, index)).trim().toLowerCase();
        const value = index < 0 ? "" : attribute.slice(index + 1).trim();
        if (key === "max-age" && /^-?\d+$/.test(value)) maxAge = Number(value);
        else if (key === "expires" && !Number.isNaN(Date.parse(value))) expires = Date.parse(value);
        else if (key === "path" && value.startsWith("/")) cookie.path = value;
        else if (key === "domain" && value) {
          const domain = value.replace(/^\./, "").toLowerCase();
          if (domainMatches(host, domain)) Object.assign(cookie, { domain, hostOnly: false });
          else foreign = true;
        }
      }
      if (foreign) continue;
      cookie.expires = maxAge !== undefined ? now + maxAge * 1000 : expires;
      this.cookies = this.cookies.filter(
        existing => !(existing.name === cookie.name && existing.domain === cookie.domain && existing.path === cookie.path),
      );
      if (cookie.expires === undefined || cookie.expires > now) this.cookies.push(cookie);
    }
  }

  /** The Cookie header for a request; longer paths first, then oldest first. */
  header(url: URL, now = Date.now()): string {
    const host = url.hostname.toLowerCase();
    this.cookies = this.cookies.filter(cookie => cookie.expires === undefined || cookie.expires > now);
    return this.cookies
      .filter(
        cookie => (cookie.hostOnly ? host === cookie.domain : domainMatches(host, cookie.domain)) && pathMatches(url.pathname, cookie.path),
      )
      .sort((a, b) => b.path.length - a.path.length)
      .map(cookie => `${cookie.name}=${cookie.value}`)
      .join("; ");
  }
}
