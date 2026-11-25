import { expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  type Capabilities,
  type Catalog,
  checkValue,
  classifyCatalogChange,
  isLanguageSchema,
  type LanguageSchema,
  obj,
  str,
  validateCatalog,
  validateManifest,
} from "../index.ts";
import { generate } from "../sdk/gen.ts";
import { checkUrl, urlPattern } from "../url.ts";
import { compileSchema, type SchemaSink } from "../validate/schema.ts";
import catalogDocument from "./fixtures/proof/catalog.json" with { type: "json" };

const https = str({ maxLength: 2048, url: { schemes: ["https"] } });
const loose = str({ maxLength: 2048, url: { schemes: ["https", "mailto"], relative: true } });

function compiled(schema: LanguageSchema, value: unknown) {
  const sink: SchemaSink = { errors: [], maxErrors: 20 };
  return { ok: compileSchema(schema)(value, "", sink), errors: sink.errors };
}

test("url_rejects_disallowed_scheme_case_insensitive", () => {
  for (const value of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,x",
    "vbscript:x",
    "http://a.example",
  ])
    expect(checkUrl(value, { schemes: ["https"] })).toBe(false);
  for (const value of ["https://a.example", "HTTPS://a.example", "HtTpS:x"])
    expect(checkUrl(value, { schemes: ["https"] })).toBe(true);
  // Compiled and interpreted checks agree, and the error is `invalid-prop` naming the schemes.
  const failed = compiled(https, "JaVaScRiPt:alert(1)");
  expect(failed.ok).toBe(false);
  expect(failed.errors[0]).toMatchObject({ kind: "invalid-prop" });
  expect(failed.errors[0]?.expected).toContain("https");
  expect(checkValue(https, "javascript:alert(1)").ok).toBe(false);
  expect(checkValue(https, "https://a.example").ok).toBe(true);
});

test("url_rejects_embedded_tab_and_newline", () => {
  for (const value of [
    "java\tscript:alert(1)",
    "java\nscript:x",
    "jav\rascript:x",
    "https://a\n.example",
    " https://a",
    "https://a b",
    "\u0000https://a",
    "https://a\u001f",
  ])
    expect(checkUrl(value, { schemes: ["https"], relative: true })).toBe(false);
  expect(compiled(loose, "java\tscript:alert(1)").ok).toBe(false);
});

test("url_rejects_protocol_relative", () => {
  for (const value of ["//evil.example", "//", "\\\\evil.example", "\\evil", "/\\evil.example"])
    expect(checkUrl(value, { schemes: ["https"], relative: true })).toBe(false);
  expect(checkUrl("/a//b", { schemes: ["https"], relative: true })).toBe(true);
});

test("url_relative_only_when_allowed", () => {
  for (const value of ["/path", "a/b.png", "../x", "#top", "?q=a:b", "", "1abc:x", ":x"])
    expect(checkUrl(value, { schemes: ["https"], relative: true })).toBe(true);
  for (const value of ["/path", "a/b.png", "#top", ""]) expect(checkUrl(value, { schemes: ["https"] })).toBe(false);
  expect(checkUrl("/path", { schemes: ["https"], relative: false })).toBe(false);
  // `a/b:c` has no scheme: the slash ends the scheme grammar, as in a browser.
  expect(checkUrl("a/b:c", { schemes: ["https"], relative: true })).toBe(true);
  // `foo:bar` has one, and it is not allowed.
  expect(checkUrl("foo:bar", { schemes: ["https"], relative: true })).toBe(false);
});

test("url_allowed_in_widget_schema", () => {
  const catalog = catalogDocument as unknown as Catalog;
  const widget = {
    format: "liveframe-manifest/1",
    id: "links",
    version: "1.0.0",
    catalogId: catalog.catalogId,
    params: obj({}),
    state: obj({ home: str({ maxLength: 200, url: { schemes: ["https"], relative: true } }) }),
    context: obj({}),
    initialState: { home: "/start" },
    sources: {},
    actions: [],
  };
  const capabilities: Capabilities = { format: "liveframe-capabilities/1", actions: {}, sources: {} };
  const context = { catalog, capabilities };
  expect(validateManifest(widget, context).ok).toBe(true);
  // The initial state is matched against the schema, so a disallowed scheme is rejected there.
  const bad = validateManifest({ ...widget, initialState: { home: "javascript:alert(1)" } }, context);
  expect(bad.ok).toBe(false);
  // A pattern is still refused beside it.
  const withPattern = validateManifest(
    { ...widget, state: obj({ home: str({ maxLength: 200, pattern: "^a" }) }), initialState: { home: "a" } },
    context,
  );
  expect(withPattern.ok).toBe(false);
});

test("url_keyword_is_closed", () => {
  const url = (rule: unknown) => ({ type: "string", maxLength: 10, url: rule });
  expect(isLanguageSchema(url({ schemes: ["https"] }))).toBe(true);
  // An empty scheme list is a relative-only rule, so it needs `relative: true`.
  expect(isLanguageSchema(url({ schemes: [], relative: true }))).toBe(true);
  for (const rule of [
    {},
    { schemes: [] },
    { schemes: [], relative: false },
    { schemes: ["HTTPS"] },
    { schemes: ["1x"] },
    { schemes: ["a b"] },
    { schemes: ["https", "https"] },
    { schemes: Array.from({ length: 17 }, (_, i) => `s${String.fromCharCode(97 + i)}`) },
    { schemes: ["https"], relative: "yes" },
    { schemes: ["https"], extra: true },
  ])
    expect(isLanguageSchema(url(rule))).toBe(false);
  // It is not a regular expression: a schema may not carry both.
  expect(isLanguageSchema({ ...url({ schemes: ["https"] }), pattern: "^a" })).toBe(false);
  const result = checkValue({ ...url({ schemes: ["https"] }), pattern: "^a" } as never, "https:");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors[0]?.pointer).toBe("/url");
});

test("url_json_schema_agrees_with_checker", () => {
  const values = [
    "https://a.example/x?y=z#f",
    "HTTPS://A.EXAMPLE",
    "mailto:a@b.example",
    "MAILTO:a@b.example",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,x",
    "//evil.example",
    "\\\\evil.example",
    "\\evil",
    "/\\evil",
    "/ok/path",
    "/a//b",
    "a/b:c",
    "../up",
    "#top",
    "?q=a:b",
    "",
    ":x",
    "1abc:x",
    "foo:bar",
    "ht+tp:x",
    "https:",
    "https",
    " https://a",
    "https://a b",
    "https://a\u0000",
    "https://a\u007f",
    "https://a b",
    "https://日本語.example",
    "ｈttps://a",
  ];
  const ajv = new Ajv2020({ strict: true });
  for (const rule of [
    { schemes: ["https"] },
    { schemes: ["https"], relative: true },
    { schemes: ["https", "mailto"], relative: true },
    { schemes: ["a+b", "c.d", "e-f"], relative: true },
    { schemes: [], relative: true },
  ]) {
    const pattern = urlPattern(rule);
    const expression = new RegExp(pattern, "u");
    const published = ajv.compile({ type: "string", pattern });
    for (const value of values) {
      const verdict = checkUrl(value, rule);
      expect(expression.test(value), `${JSON.stringify(rule)} ${JSON.stringify(value)}`).toBe(verdict);
      expect(published(value)).toBe(verdict);
    }
  }
});

test("url_pattern_is_linear", () => {
  // No nested quantifier: every repetition applies to a flat character class, never to a group.
  const pattern = urlPattern({ schemes: ["https"], relative: true });
  expect(pattern).not.toMatch(/\)[*+?{]/);
  const expression = new RegExp(pattern, "u");
  expect(expression.test(`${"a".repeat(200_000)}:`)).toBe(false);
  expect(expression.test(`a${"+".repeat(200_000)}`)).toBe(true);
});

test("url_generated_types_and_schemas_document_the_schemes", () => {
  const source = generate(catalogDocument as unknown as Catalog);
  expect(source).toContain("/** Expects a URL with scheme https or a relative reference. */");
});

test("url_changes_classify_catalog_changes", () => {
  const catalog = (schema: LanguageSchema) => {
    const doc = structuredClone(catalogDocument) as unknown as Catalog;
    const image = doc.definitions.find((d) => d.kind === "image");
    if (!image) throw Error("Expected image");
    (image.props.properties as Record<string, LanguageSchema>).src = schema;
    const result = validateCatalog(doc);
    if (!result.ok) throw Error(JSON.stringify(result.errors));
    return result.value;
  };
  const base = catalog(str({ maxLength: 2048, url: { schemes: ["https"] } }));
  const wider = catalog(str({ maxLength: 2048, url: { schemes: ["https", "mailto"], relative: true } }));
  expect(classifyCatalogChange(base, wider).level).toBe("minor");
  const narrower = classifyCatalogChange(wider, base);
  expect(narrower.level).toBe("major");
  expect(narrower.reasons).toContain("kind image.src url relative changed");
  expect(classifyCatalogChange(catalog(str({ maxLength: 2048 })), base).level).toBe("major");
  expect(classifyCatalogChange(base, catalog(str({ maxLength: 2048 }))).level).toBe("minor");
});

const hosted = { schemes: ["https"], relative: true, hosts: ["assets.example.com", "*.cdn.example.com", "127.0.0.1"] };

test("url_hosts_case_table", () => {
  const rows: [string, boolean, string][] = [
    ["https://assets.example.com/x.png", true, "a listed host"],
    ["HTTPS://Assets.Example.com:443/x.png", true, "mixed case and a port"],
    ["https://assets.example.com", true, "no path"],
    ["https://assets.example.com?q#f", true, "query straight after the host"],
    ["https://assets.example.com./x", true, "one trailing dot"],
    ["https://a.cdn.example.com/x", true, "one label below a wildcard"],
    ["https://a.b.cdn.example.com/x", true, "two labels below a wildcard"],
    ["https://127.0.0.1:8080/", true, "a listed IPv4 literal"],
    ["https://cdn.example.com/x", false, "a wildcard does not match its apex"],
    ["https://evilcdn.example.com/x", false, "a suffix that is not a label boundary"],
    ["https://assets.example.com@evil.example/", false, "userinfo"],
    ["https://evil.example@assets.example.com/", false, "userinfo before a listed host"],
    ["https://user:pw@assets.example.com/", false, "userinfo with a password"],
    ["https://assets.example.com\\@evil.example/", false, "a backslash in the authority"],
    ["https:\\\\assets.example.com/", false, "backslashes for slashes"],
    ["https:/\\assets.example.com/", false, "a backslash for the second slash"],
    ["https:assets.example.com/x", false, "missing slashes"],
    ["https:/assets.example.com/x", false, "one slash"],
    ["https:///assets.example.com/x", false, "three slashes"],
    ["https://", false, "an empty host"],
    ["https:///", false, "an empty host before a path"],
    ["https://:443/", false, "a port with no host"],
    ["https://.assets.example.com/", false, "a leading dot"],
    ["https://assets.example.com../", false, "two trailing dots"],
    ["https://assets..example.com/", false, "an empty inner label"],
    ["https://x..cdn.example.com/", false, "an empty label below a wildcard"],
    ["https://assets%2eexample.com/", false, "a percent-encoded host"],
    ["https://%61ssets.example.com/", false, "a percent-encoded letter"],
    ["https://аssets.example.com/", false, "a non-ASCII (Cyrillic) host"],
    ["https://ａssets.example.com/", false, "a fullwidth letter"],
    ["https://assets.example.com:/", false, "an empty port"],
    ["https://assets.example.com:123456/", false, "a six-digit port"],
    ["https://assets.example.com:44a/", false, "a non-digit port"],
    ["https://assets.example.com.evil.example/", false, "a listed host as a prefix"],
    ["https://10.0.0.1/", false, "an IPv4 literal not listed"],
    ["https://0x7f.0.0.1/", false, "another spelling of a listed IPv4 literal"],
    ["https://2130706433/", false, "a decimal spelling of a listed IPv4 literal"],
    ["https://[::1]/", false, "an IPv6 literal"],
    ["https://[::ffff:127.0.0.1]/", false, "an IPv4-mapped IPv6 literal"],
    ["https://assets.example.com\t/", false, "a tab a browser would strip"],
    ["mailto:a@assets.example.com", false, "a scheme with no authority"],
    ["http://assets.example.com/", false, "a scheme not listed"],
  ];
  for (const [value, verdict, bypass] of rows) expect(checkUrl(value, hosted), bypass).toBe(verdict);
  // Internationalised hosts are written in their `xn--` form on both sides.
  const idn = { schemes: ["https"], hosts: ["xn--nxasmq6b.example"] };
  expect(checkUrl("https://xn--nxasmq6b.example/", idn)).toBe(true);
  expect(checkUrl("https://XN--NXASMQ6B.example/", idn)).toBe(true);
  expect(checkUrl("https://βόλος.example/", idn)).toBe(false);
});

test("relative_reference_is_unaffected_by_hosts", () => {
  for (const value of ["/path", "a/b.png", "../x", "#top", "?q=a:b", ""]) {
    expect(checkUrl(value, hosted)).toBe(true);
    expect(checkUrl(value, { ...hosted, relative: false })).toBe(false);
  }
  for (const value of ["//assets.example.com/x", "\\\\assets.example.com", "/\\assets.example.com"])
    expect(checkUrl(value, hosted)).toBe(false);
});

test("url_pattern_agrees_with_check_url_on_hosts", () => {
  const schemes = ["https://", "HTTPS://", "https:", "https:/", "https:\\\\", "https:///", "mailto:", "ftp://", ""];
  const authorities = [
    "assets.example.com",
    "ASSETS.example.COM",
    "assets.example.com.",
    "assets.example.com..",
    "assets..example.com",
    ".assets.example.com",
    "a.cdn.example.com",
    "a.b.cdn.example.com",
    "cdn.example.com",
    "evilcdn.example.com",
    "x..cdn.example.com",
    "-.cdn.example.com",
    "127.0.0.1",
    "127.0.0.1.",
    "0x7f.0.0.1",
    "[::1]",
    "assets.example.com@evil.example",
    "u@assets.example.com",
    "assets%2eexample.com",
    "аssets.example.com",
    "assets.example.com.evil",
    "",
    ".",
  ];
  const tails = ["", "/", "/x.png", "?q", "#f", ":443/", ":", ":123456", ":44a", "\\x", " ", "@evil/"];
  const ajv = new Ajv2020({ strict: true });
  for (const rule of [hosted, { schemes: ["https", "mailto"], hosts: ["assets.example.com"] }]) {
    const pattern = urlPattern(rule);
    const expression = new RegExp(pattern, "u");
    const published = ajv.compile({ type: "string", pattern });
    let accepted = 0;
    for (const scheme of schemes)
      for (const authority of authorities)
        for (const tail of tails) {
          const value = `${scheme}${authority}${tail}`;
          const verdict = checkUrl(value, rule);
          if (verdict) accepted++;
          expect(expression.test(value), `${JSON.stringify(rule)} ${JSON.stringify(value)}`).toBe(verdict);
          expect(published(value)).toBe(verdict);
        }
    expect(accepted).toBeGreaterThan(0);
  }
  // Still linear: the only group quantifier is the optional port, and a long host is decided quickly.
  const pattern = urlPattern(hosted);
  expect(pattern).not.toMatch(/\)[*+{]/);
  const expression = new RegExp(pattern, "u");
  expect(expression.test(`https://${"a.".repeat(100_000)}cdn.example.co/`)).toBe(false);
  expect(expression.test(`https://${"a.".repeat(100_000)}cdn.example.com/`)).toBe(true);
});

test("relative_only_rule_refuses_every_scheme_and_says_so", () => {
  const src = str({ maxLength: 2048, url: { schemes: [], relative: true } });
  for (const value of ["https://cdn.example.com/a.png", "HTTP://a", "data:image/png,x", "//evil.example"]) {
    const result = compiled(src, value);
    expect(result.ok, value).toBe(false);
    expect(result.errors[0]?.expected).toBe("a relative reference");
  }
  for (const value of ["/logo.png", "logo.png", "../a.png", "#x"]) expect(compiled(src, value).ok, value).toBe(true);
});

test("url_rule_rejects_a_malformed_host_entry_at_install", () => {
  const url = (hosts: unknown) => ({ type: "string", maxLength: 10, url: { schemes: ["https"], hosts } });
  expect(isLanguageSchema(url(["cdn.example.com", "*.example.com", "127.0.0.1", "xn--nxasmq6b.example"]))).toBe(true);
  for (const hosts of [
    [],
    ["CDN.example.com"],
    ["https://cdn.example.com"],
    ["cdn.example.com/x"],
    ["cdn.example.com:443"],
    ["a.*.example.com"],
    ["*example.com"],
    ["*"],
    ["*.*.example.com"],
    ["cdn.example.com."],
    ["cdn..example.com"],
    ["βόλος.example"],
    ["[::1]"],
    ["a", "a"],
    Array.from({ length: 65 }, (_, i) => `h${i}.example`),
  ])
    expect(isLanguageSchema(url(hosts)), JSON.stringify(hosts).slice(0, 60)).toBe(false);
  const doc = structuredClone(catalogDocument) as unknown as Catalog;
  const image = doc.definitions.find((d) => d.kind === "image");
  if (!image) throw Error("Expected image");
  (image.props.properties as Record<string, unknown>).src = {
    type: "string",
    maxLength: 2048,
    url: { schemes: ["https"], hosts: ["Assets.example.com"] },
  };
  const result = validateCatalog(doc);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors[0]?.kind).toBe("invalid-document");
});

test("tree_with_off_list_image_is_invalid_prop_at_the_prop", () => {
  const src = str({ maxLength: 2048, url: { schemes: ["https"], hosts: ["assets.example.com"] } });
  const off = compiled(src, "https://evil.example/x.png");
  expect(off.ok).toBe(false);
  expect(off.errors[0]).toMatchObject({ kind: "invalid-prop" });
  expect(off.errors[0]?.expected).toContain("on host assets.example.com");
  expect(compiled(src, "https://assets.example.com/x.png").ok).toBe(true);
  expect(checkValue(src, "https://evil.example/x.png").ok).toBe(false);
  expect(checkValue(src, "https://assets.example.com/x.png").ok).toBe(true);
});

test("url_hosts_changes_classify_catalog_changes", () => {
  const catalog = (url: LanguageSchema) => {
    const doc = structuredClone(catalogDocument) as unknown as Catalog;
    const image = doc.definitions.find((d) => d.kind === "image");
    if (!image) throw Error("Expected image");
    (image.props.properties as Record<string, LanguageSchema>).src = url;
    const result = validateCatalog(doc);
    if (!result.ok) throw Error(JSON.stringify(result.errors));
    return result.value;
  };
  const open = catalog(str({ maxLength: 2048, url: { schemes: ["https"] } }));
  const one = catalog(str({ maxLength: 2048, url: { schemes: ["https"], hosts: ["a.example"] } }));
  const two = catalog(str({ maxLength: 2048, url: { schemes: ["https"], hosts: ["a.example", "b.example"] } }));
  expect(classifyCatalogChange(open, one).reasons).toContain("kind image.src url hosts changed");
  expect(classifyCatalogChange(open, one).level).toBe("major");
  expect(classifyCatalogChange(one, open).level).toBe("minor");
  expect(classifyCatalogChange(one, two).level).toBe("minor");
  expect(classifyCatalogChange(two, one).reasons).toContain("kind image.src url host b.example removed");
  expect(classifyCatalogChange(two, one).level).toBe("major");
});
