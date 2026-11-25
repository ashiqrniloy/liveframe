/**
 * The `url` keyword of a string schema: schemes it may carry, whether a relative reference is allowed, and
 * optionally the hosts a value with a scheme may name.
 */
export type UrlRule = {
  readonly schemes: readonly string[];
  readonly relative?: boolean;
  readonly hosts?: readonly string[];
};

/**
 * A `hosts` entry: a lowercase ASCII host (`cdn.example.com`, `127.0.0.1`, an internationalised host in its
 * `xn--` form) or a leading-wildcard form (`*.example.com`) that matches one or more labels below it.
 */
export const HOST_ENTRY = "^(?:\\*\\.)?[a-z0-9-]+(?:\\.[a-z0-9-]+)*$";

/** At most this many entries in a deployment's host list (`urlHosts`, `allowHosts`). */
export const MAX_HOST_LIST = 64;
const hostEntry = new RegExp(HOST_ENTRY);

/**
 * Where a deployment's host list is malformed, as a pointer suffix: `""` for the list itself, `/<i>` for an entry.
 * Undefined when it is an array of at most `MAX_HOST_LIST` `HOST_ENTRY` hosts of at most 253 characters.
 */
export function hostListProblem(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length > MAX_HOST_LIST) return "";
  const bad = value.findIndex((entry) => typeof entry !== "string" || entry.length > 253 || !hostEntry.test(entry));
  return bad === -1 ? undefined : `/${bad}`;
}

const isLetter = (code: number): boolean => (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
const isDigit = (code: number): boolean => code >= 48 && code <= 57;
/** `ALPHA *( ALPHA / DIGIT / "+" / "-" / "." )` (RFC 3986 §3.1); the first character must be a letter. */
const isSchemeCharacter = (code: number, first: boolean): boolean =>
  isLetter(code) || (!first && (isDigit(code) || code === 43 || code === 45 || code === 46));
/** A host label character: ASCII letter, digit or hyphen. */
const isLabelCharacter = (code: number): boolean => isLetter(code) || isDigit(code) || code === 45;
/** What may follow the authority: `/`, `?`, `#` or the end. */
const endsAuthority = (code: number): boolean => Number.isNaN(code) || code === 47 || code === 63 || code === 35;

/** Whether a lowercased host with nonempty labels matches an entry: exact, or below a `*.` entry's suffix. */
function hostListed(host: string, hosts: readonly string[]): boolean {
  return hosts.some((entry) =>
    entry.startsWith("*.") ? host.length > entry.length - 1 && host.endsWith(entry.slice(1)) : host === entry,
  );
}

/**
 * The strict authority after `scheme:`: `//host[:port]` followed by `/`, `?`, `#` or the end. The host is
 * dot-separated nonempty labels of ASCII letters, digits and hyphens, with one optional trailing dot, so
 * userinfo, a backslash, a percent-encoded or non-ASCII host, an IPv6 literal and an empty host never match.
 * The port is one to five digits. One pass over the authority, then a comparison against each entry.
 */
function checkAuthority(value: string, start: number, hosts: readonly string[]): boolean {
  if (value.charCodeAt(start) !== 47 || value.charCodeAt(start + 1) !== 47) return false;
  const from = start + 2;
  let i = from;
  let labelStart = i;
  for (; ; i++) {
    const code = value.charCodeAt(i);
    if (isLabelCharacter(code)) continue;
    if (i === labelStart) {
      // An empty label is allowed only as the one trailing dot, after at least one label.
      if (!(i > from && value.charCodeAt(i - 1) === 46 && code !== 46)) return false;
    }
    if (code === 46) {
      labelStart = i + 1;
      continue;
    }
    break;
  }
  const hostEnd = value.charCodeAt(i - 1) === 46 ? i - 1 : i;
  if (value.charCodeAt(i) === 58) {
    const portStart = ++i;
    while (isDigit(value.charCodeAt(i))) i++;
    if (i === portStart || i - portStart > 5) return false;
  }
  return endsAuthority(value.charCodeAt(i)) && hostListed(value.slice(from, hostEnd).toLowerCase(), hosts);
}

/**
 * One linear pass, no `URL` global. Any C0 control or space is rejected first, since a browser strips tab and
 * newline and trims the rest before it reads the scheme. A value with a scheme must name an allowed one
 * (compared ASCII case-insensitively) and, when the rule lists `hosts`, a listed host in the strict authority
 * form. A value without one is a relative reference: allowed only with `relative`, and never when it starts
 * `//` or `/\` (protocol-relative) or `\` (a backslash is a slash in a browser).
 */
export function checkUrl(value: string, rule: UrlRule): boolean {
  let scheme = true;
  let colon = -1;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20) return false;
    if (!scheme) continue;
    if (code === 58) {
      if (i > 0) colon = i;
      scheme = false;
    } else if (!isSchemeCharacter(code, i === 0)) scheme = false;
  }
  if (colon > 0)
    return (
      rule.schemes.includes(value.slice(0, colon).toLowerCase()) &&
      (rule.hosts === undefined || checkAuthority(value, colon + 1, rule.hosts))
    );
  if (rule.relative !== true) return false;
  const first = value[0];
  const second = value[1];
  return first !== "\\" && !(first === "/" && (second === "/" || second === "\\"));
}

/** What a failing value should have been, for `expected`. */
export function urlExpected(rule: UrlRule): string {
  if (rule.schemes.length === 0) return "a relative reference";
  const hosts = rule.hosts ? ` on host ${rule.hosts.join(", ")}` : "";
  return `a URL with scheme ${rule.schemes.join(", ")}${hosts}${rule.relative === true ? " or a relative reference" : ""}`;
}

/**
 * A deployment's narrowing of `rule` (`compileValidator({ urlHosts })`): a value must pass both rules. With
 * hosts, a value with a scheme must name one of them; with none, no value with a scheme passes. A relative
 * reference is still governed by the rule's `relative` alone.
 */
export function narrowUrl(rule: UrlRule, urlHosts: readonly string[]): UrlRule {
  const relative = rule.relative === true ? { relative: true } : {};
  return urlHosts.length ? { schemes: rule.schemes, ...relative, hosts: urlHosts } : { schemes: [], ...relative };
}

/** What a value failing a deployment's narrowing should have been, for `expected`. */
export function deploymentExpected(urlHosts: readonly string[]): string {
  return urlHosts.length
    ? `a URL on a host this deployment allows: ${urlHosts.join(", ")}`
    : "no absolute URL: this deployment allows no host";
}

const caseless = (text: string): string =>
  [...text]
    .map((c) => (isLetter(c.charCodeAt(0)) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c.replace(/[*+.]/, "\\$&")))
    .join("");

/** The authority as a pattern: no empty label, then a listed host, one optional trailing dot and a port. */
function authorityPattern(hosts: readonly string[]): string {
  const host = hosts
    .map((entry) =>
      entry.startsWith("*.") ? `[A-Za-z0-9-][A-Za-z0-9.-]*${caseless(entry.slice(1))}` : caseless(entry),
    )
    .join("|");
  return `//(?![A-Za-z0-9.-]*\\.\\.)(?:${host})\\.?(?::[0-9]{1,5})?(?![^/?#])`;
}

/**
 * An anchored ECMAScript pattern with the same verdicts as `checkUrl`, for JSON Schema output. A lookahead over
 * the control class, then either an allowed scheme (and, with `hosts`, the strict authority) or (when relative)
 * the negation of "starts with a scheme" and of the two protocol-relative starts. No group is repeated.
 */
export function urlPattern(rule: UrlRule): string {
  const authority = rule.hosts ? authorityPattern(rule.hosts) : "";
  const relative = "(?![A-Za-z][A-Za-z0-9+.-]*:)(?!\\\\)(?!/[/\\\\])";
  const forms = [
    ...(rule.schemes.length ? [`(?:${rule.schemes.map(caseless).join("|")}):${authority}`] : []),
    ...(rule.relative === true ? [relative] : []),
  ];
  return `^(?![\\s\\S]*[\\x00-\\x20])(?:${forms.length ? forms.join("|") : "(?!)"})[\\s\\S]*$`;
}
