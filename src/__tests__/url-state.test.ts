import { expect, test } from "bun:test";
import { LiveframeFailure } from "../errors.ts";
import {
  arr,
  bool,
  type Capabilities,
  type Catalog,
  decodeUrlState,
  encodeUrlState,
  int,
  type Manifest,
  num,
  obj,
  str,
  validateManifest,
} from "../index.ts";
import catalogData from "./fixtures/catalog.json" with { type: "json" };

const catalog = catalogData as Catalog;
const capabilities: Capabilities = { format: "liveframe-capabilities/1", actions: {}, sources: {} };

const state = obj(
  {
    tab: str({ maxLength: 16, enum: ["all", "open", "done"] }),
    q: str({ maxLength: 64 }),
    page: int({ minimum: 1, maximum: 1000 }),
    ratio: num(),
    wide: bool(),
    owner: str({ maxLength: 64, minLength: 1, nullable: true }),
    limit: int({ nullable: true }),
    tags: arr(str({ maxLength: 32, minLength: 1 }), { maxItems: 8 }),
    ids: arr(int(), { maxItems: 8 }),
    flags: arr(bool(), { maxItems: 4 }),
    secret: str({ maxLength: 64 }),
  },
  { note: str({ maxLength: 64 }) },
);
const initialState = {
  tab: "all",
  q: "",
  page: 1,
  ratio: 0.5,
  wide: false,
  owner: null,
  limit: null,
  tags: [],
  ids: [],
  flags: [],
  secret: "s",
};
const manifest: Manifest = {
  format: "liveframe-manifest/1",
  id: "list",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state,
  context: obj({}),
  initialState,
  sources: {},
  actions: [],
  urlState: ["tab", "q", "page", "ratio", "wide", "owner", "limit", "tags", "ids", "flags", "note"],
};

/** Through a real query serialiser, as an app's router would. */
function viaQuery(pairs: readonly (readonly [string, string])[]): [string, string][] {
  return [...new URLSearchParams(new URLSearchParams(pairs as [string, string][]).toString())];
}
function decoded(pairs: Iterable<readonly [string, string]>, current: unknown = initialState, prefix?: string) {
  const result = decodeUrlState(manifest, pairs, current, prefix === undefined ? undefined : { prefix });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

test("manifest_accepts_url_state", () => {
  expect(validateManifest(manifest, { catalog, capabilities }).ok).toBe(true);
});

test("url_state_round_trips_for_every_bound_type", () => {
  const states = [
    initialState,
    { ...initialState, tab: "done", q: "a&b=c?d#e/f%20+ g ü 🙂", page: 999, ratio: -1.25e-7, wide: true },
    { ...initialState, q: "", owner: "x", limit: 0, tags: ["one", "t&o", "=", "%"], ids: [0, -3, 7], flags: [false] },
    { ...initialState, owner: null, limit: -42, tags: ["solo"], ids: [], flags: [true, false, true] },
    { ...initialState, note: "" },
    { ...initialState, note: "with spaces & such", ratio: 1e21 },
  ];
  for (const value of states) {
    const round = decoded(viaQuery(encodeUrlState(manifest, value)));
    for (const key of manifest.urlState ?? []) expect([key, round[key]]).toEqual([key, (value as never)[key]]);
  }
});

test("url_state_omits_initial_values", () => {
  expect(encodeUrlState(manifest, initialState)).toEqual([]);
  expect(encodeUrlState(manifest, { ...initialState, page: 2, tags: ["x", "y"] })).toEqual([
    ["page", "2"],
    ["tags", "x"],
    ["tags", "y"],
  ]);
  // Unbound keys never encode, and `[]` against a non-empty default is one empty pair.
  expect(
    encodeUrlState({ ...manifest, initialState: { ...initialState, ids: [1] } }, { ...initialState, secret: "t" }),
  ).toEqual([["ids", ""]]);
});

test("url_state_absent_key_takes_initial_state", () => {
  const current = { ...initialState, tab: "open", page: 4, note: "kept?" };
  const next = decoded([["q", "x"]], current);
  expect(next.tab).toBe("all");
  expect(next.page).toBe(1);
  expect(next.q).toBe("x");
  // `note` is bound and absent from `initialState`, so a clean URL removes it.
  expect(Object.hasOwn(next, "note")).toBe(false);
});

test("url_state_is_validated_on_the_way_in", () => {
  const current = { ...initialState, secret: "unchanged" };
  const cases: [string, string, string][] = [
    ["tab", "nope", "/state/tab"],
    ["page", "0", "/state/page"],
    ["page", "1.5", "/state/page"],
    ["page", "0x10", "/state/page"],
    ["ratio", "Infinity", "/state/ratio"],
    ["ratio", "1e999", "/state/ratio"],
    ["wide", "yes", "/state/wide"],
    ["wide", "", "/state/wide"],
    ["owner", "", "/state/owner"],
    ["ids", "", "/state/ids"],
    ["ids", "two", "/state/ids"],
  ];
  for (const [name, text, pointer] of cases) {
    const pairs: [string, string][] =
      name === "ids" && text === ""
        ? [
            ["ids", "1"],
            ["ids", ""],
          ]
        : [[name, text]];
    if (name === "owner") {
      // `""` is `null` for a nullable key, which the schema admits: the reserved text decodes, never fails.
      expect(decoded(pairs, current).owner).toBeNull();
      continue;
    }
    const result = decodeUrlState(manifest, pairs, current);
    expect([name, text, result.ok]).toEqual([name, text, false]);
    if (!result.ok) {
      expect(result.errors[0]?.kind).toBe("invalid-prop");
      expect(result.errors[0]?.pointer.startsWith(pointer)).toBe(true);
    }
  }
  expect(current.secret).toBe("unchanged");
});

test("url_state_ignores_unbound_and_unknown_keys", () => {
  const current = { ...initialState, secret: "mine" };
  const next = decoded(
    [
      ["secret", "theirs"],
      ["unknown", "1"],
      ["constructor", "x"],
    ],
    current,
  );
  expect(next.secret).toBe("mine");
  expect(Object.hasOwn(next, "unknown")).toBe(false);
  expect(Object.hasOwn(next, "constructor")).toBe(false);
});

test("url_state_prefix_isolates_two_placements", () => {
  const a = encodeUrlState(manifest, { ...initialState, tab: "open" }, { prefix: "a." });
  const b = encodeUrlState(manifest, { ...initialState, tab: "done", page: 3 }, { prefix: "b." });
  const query = viaQuery([...a, ...b]);
  expect(decoded(query, initialState, "a.")).toMatchObject({ tab: "open", page: 1 });
  expect(decoded(query, initialState, "b.")).toMatchObject({ tab: "done", page: 3 });
  // Unprefixed decoding sees neither.
  expect(decoded(query)).toMatchObject({ tab: "all", page: 1 });
  for (const prefix of ["a b", "a/", "x".repeat(33), "ü", "a=", "a&"])
    expect(() => encodeUrlState(manifest, initialState, { prefix })).toThrow(TypeError);
  expect(() => decodeUrlState(manifest, [], initialState, { prefix: "?" })).toThrow(TypeError);
  expect(encodeUrlState(manifest, { ...initialState, page: 2 }, { prefix: "A-z._~0" })).toEqual([["A-z._~0page", "2"]]);
});

test("url_state_rejects_hostile_pairs", () => {
  const hostile: [string, string][][] = [
    [["q", "x".repeat(65)]],
    [["page", "true"]],
    [["wide", "1"]],
    [
      ["tab", "open"],
      ["tab", "done"],
    ],
    [
      ["tags", "a"],
      ["tags", "b"],
      ["tags", "c"],
      ["tags", "d"],
      ["tags", "e"],
      ["tags", "f"],
      ["tags", "g"],
      ["tags", "h"],
      ["tags", "i"],
    ],
  ];
  for (const pairs of hostile) {
    const result = decodeUrlState(manifest, pairs, initialState);
    expect([pairs[0]?.[0], result.ok]).toEqual([pairs[0]?.[0], false]);
    if (!result.ok) expect(result.errors.every((error) => error.kind === "invalid-prop")).toBe(true);
  }
  // `__proto__` names no bound key, so it is ignored and the result keeps a plain prototype.
  const next = decoded([
    ["__proto__", "x"],
    ["q", "ok"],
  ]);
  expect(Object.getPrototypeOf(next)).toBe(Object.prototype);
  expect(Object.hasOwn(next, "__proto__")).toBe(false);
  // A state key named `__proto__` stays an own data property when bound.
  const proto = {
    ...manifest,
    state: obj({ ["__proto__"]: str({ maxLength: 8 }) }),
    initialState: JSON.parse('{"__proto__":"a"}'),
    urlState: ["__proto__"],
  };
  const own = decodeUrlState(proto, [["__proto__", "b"]], JSON.parse('{"__proto__":"a"}'));
  expect(own.ok).toBe(true);
  if (own.ok) {
    expect(Object.getPrototypeOf(own.value)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(own.value, "__proto__")?.value).toBe("b");
  }
  // A non-object current state is refused, not merged.
  expect(decodeUrlState(manifest, [], "state").ok).toBe(false);
});

test("url_state_needs_a_valid_manifest_and_state", () => {
  expect(() => encodeUrlState({ ...manifest, urlState: ["missing"] }, initialState)).toThrow(LiveframeFailure);
  expect(() => decodeUrlState({}, [], initialState)).toThrow(LiveframeFailure);
  expect(() => encodeUrlState(manifest, { ...initialState, page: "two" })).toThrow(LiveframeFailure);
  expect(() => encodeUrlState(manifest, null)).toThrow(TypeError);
});

test("manifest_rejects_unknown_duplicate_and_unbindable_url_state_keys", () => {
  const rows: [unknown, string, string][] = [
    [["missing"], "/urlState/0", "unknown-name"],
    [["tab", "tab"], "/urlState/1", "invalid-document"],
    [[], "/urlState", "invalid-document"],
    [Array.from({ length: 33 }, () => "tab"), "/urlState", "invalid-document"],
    [["cursor"], "/urlState/0", "invalid-document"],
    [["choice"], "/urlState/0", "invalid-document"],
    [["grid"], "/urlState/0", "invalid-document"],
    [["maybeIds"], "/urlState/0", "invalid-document"],
    [["nullIds"], "/urlState/0", "invalid-document"],
    [["blank"], "/urlState/0", "invalid-document"],
    [["blanks"], "/urlState/0", "invalid-document"],
    [["blankEnum"], "/urlState/0", "invalid-document"],
  ];
  const wide = obj(
    { tab: str({ maxLength: 8 }) },
    {
      cursor: obj({ at: str({ maxLength: 8 }) }),
      choice: { discriminator: "k", mapping: { a: obj({ x: str({ maxLength: 1 }) }) } } as never,
      grid: arr(arr(int(), { maxItems: 2 }), { maxItems: 2 }),
      maybeIds: arr(int({ nullable: true }), { maxItems: 2 }),
      nullIds: arr(int(), { maxItems: 2, nullable: true }),
      blank: str({ maxLength: 8, nullable: true }),
      blanks: arr(str({ maxLength: 8 }), { maxItems: 2 }),
      blankEnum: str({ maxLength: 8, enum: ["", "x"], nullable: true }),
      fine: str({ maxLength: 8, minLength: 1, nullable: true }),
    },
  );
  const base = { ...manifest, state: wide, initialState: { tab: "a" } };
  expect(validateManifest({ ...base, urlState: ["tab", "fine"] }, { catalog, capabilities }).ok).toBe(true);
  for (const [urlState, pointer, kind] of rows) {
    const result = validateManifest({ ...base, urlState }, { catalog, capabilities });
    expect([urlState, result.ok]).toEqual([urlState, false]);
    if (!result.ok)
      expect([urlState, result.errors]).toEqual([
        urlState,
        expect.arrayContaining([expect.objectContaining({ pointer, kind })]),
      ]);
  }
});

test("url_state_codec_is_host_api_free", async () => {
  const source = await Bun.file(new URL("../formats/url-state.ts", import.meta.url)).text();
  // Comments and message text may say "URL"; code may not reach a URL API.
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|"(?:[^"\\\n]|\\.)*"|`[^`]*`/gm, "");
  for (const name of ["URL", "URLSearchParams", "history", "location", "encodeURIComponent", "decodeURIComponent"])
    expect([name, new RegExp(`\\b${name}\\b`).test(code)]).toEqual([name, false]);
});
