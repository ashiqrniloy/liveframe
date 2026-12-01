import { expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { vocabularySchema } from "../formats/vocabulary.ts";
import { type Catalog, classifyCatalogChange, semantics, type Vocabulary, validateVocabulary } from "../index.ts";
import proofCatalog from "./fixtures/proof/catalog.json" with { type: "json" };
import proofVocabulary from "./fixtures/vocabulary.json" with { type: "json" };

const vocabulary = {
  colourRoles: ["surface.base", "text.muted"],
  surfaceRoles: ["surface.base"],
  fillableRoles: [],
  tones: { muted: "text.muted" },
  typographyRoles: ["body"],
  surfaceTypography: "body",
  space: ["space.0"],
  radius: ["radius.control"],
  size: ["size.rail"],
  breakpoints: ["bp.sm"],
} as const satisfies Vocabulary;

function rejects(doc: unknown, kind: string, pointer: string) {
  const result = validateVocabulary(doc);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors).toContainEqual(expect.objectContaining({ kind, pointer }));
}

test("vocabulary_requires_surface_typography", () => {
  const { surfaceTypography: _, ...missing } = vocabulary;
  rejects(missing, "invalid-document", "/surfaceTypography");
  expect(new Ajv2020({ strict: true }).compile(vocabularySchema)(missing)).toBe(false);
});

test("surface_typography_must_be_a_declared_role", () => {
  rejects({ ...vocabulary, surfaceTypography: "display" }, "unknown-name", "/surfaceTypography");
  rejects({ ...vocabulary, typographyRoles: [] }, "unknown-name", "/surfaceTypography");
  expect(validateVocabulary({ ...vocabulary, typographyRoles: ["display"], surfaceTypography: "display" }).ok).toBe(
    true,
  );
});

test("vocabulary_subsets_must_be_declared", () => {
  for (const key of ["surfaceRoles", "fillableRoles"] as const)
    rejects({ ...vocabulary, [key]: ["missing"] }, "unknown-name", `/${key}/0`);
});

test("tones_map_to_declared_roles", () => {
  rejects({ ...vocabulary, tones: { danger: "text.danger" } }, "unknown-name", "/tones/danger");
  rejects({ ...vocabulary, tones: { constructor: "constructor" } }, "unknown-name", "/tones/constructor");
  expect(
    validateVocabulary({
      ...vocabulary,
      colourRoles: ["constructor"],
      tones: { constructor: "constructor" },
      surfaceRoles: [],
    }).ok,
  ).toBe(true);
});

const malformed: readonly (readonly [unknown, string])[] = [
  [null, ""],
  [[], ""],
  [{ ...vocabulary, extra: true }, "/extra"],
  ...[undefined, null, 3, "Body", "body..small", "a".repeat(65)].map(
    (surfaceTypography) => [{ ...vocabulary, surfaceTypography }, "/surfaceTypography"] as const,
  ),
  [{ ...vocabulary, space: undefined }, "/space"],
  [{ ...vocabulary, colourRoles: ["text.muted", "text.muted"] }, "/colourRoles/1"],
  [{ ...vocabulary, typographyRoles: ["a".repeat(65)] }, "/typographyRoles/0"],
  [{ ...vocabulary, typographyRoles: ["Body"] }, "/typographyRoles/0"],
  [{ ...vocabulary, typographyRoles: ["body..small"] }, "/typographyRoles/0"],
  [{ ...vocabulary, typographyRoles: [3] }, "/typographyRoles/0"],
  [{ ...vocabulary, typographyRoles: Array.from({ length: 257 }, (_, i) => `type.${i}`) }, "/typographyRoles"],
  ...(["space", "radius", "size", "breakpoints"] as const).map(
    (key) => [{ ...vocabulary, [key]: ["wrong.name"] }, `/${key}/0`] as const,
  ),
  [{ ...vocabulary, tones: [] }, "/tones"],
  [{ ...vocabulary, tones: { "bad/name~": "text.muted" } }, "/tones/bad~1name~0"],
  [{ ...vocabulary, tones: { ["a".repeat(65)]: "text.muted" } }, `/tones/${"a".repeat(65)}`],
  [{ ...vocabulary, tones: { muted: 3 } }, "/tones/muted"],
  [
    { ...vocabulary, tones: Object.fromEntries(Array.from({ length: 257 }, (_, i) => [`tone.${i}`, "text.muted"])) },
    "/tones",
  ],
];

test("vocabulary_names_are_bounded_and_unique", () => {
  for (const [doc, pointer] of malformed) rejects(doc, "invalid-document", pointer);
  const { space: _, ...missing } = vocabulary;
  rejects(missing, "invalid-document", "/space");
  expect(
    validateVocabulary({ ...vocabulary, typographyRoles: ["a".repeat(64)], surfaceTypography: "a".repeat(64) }).ok,
  ).toBe(true);
  expect(
    validateVocabulary({
      ...vocabulary,
      typographyRoles: Array.from({ length: 256 }, (_, i) => `type.${i}`),
      surfaceTypography: "type.0",
    }).ok,
  ).toBe(true);
});

test("vocabulary_schema_matches_structural_validation", () => {
  const validate = new Ajv2020({ strict: true }).compile(vocabularySchema);
  expect(validate(vocabulary)).toBe(true);
  for (const [doc] of malformed) expect(validate(doc)).toBe(false);
  // Cross-document references are install-time checks, beyond structural JSON Schema.
  expect(validate({ ...vocabulary, tones: { danger: "text.danger" } })).toBe(true);
  expect(validate({ ...vocabulary, surfaceTypography: "display" })).toBe(true);
});

test("vocabulary_errors_are_bounded", () => {
  const result = validateVocabulary({
    ...vocabulary,
    surfaceRoles: Array.from({ length: 256 }, (_, i) => `missing.${i}`),
  });
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors).toHaveLength(20);
});

test("vocabulary_returns_original_value", () => {
  const result = validateVocabulary(vocabulary);
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe(vocabulary);
  expect(validateVocabulary({ ...vocabulary, colourRoles: [], surfaceRoles: [], tones: {} }).ok).toBe(true);
});

test("vocabulary_validation_is_linear", () => {
  const result = validateVocabulary(proofVocabulary);
  expect(result.ok).toBe(true);
  expect(new Ajv2020({ strict: true }).compile(vocabularySchema)(proofVocabulary)).toBe(true);
  const countReads = (count: number) => {
    let reads = 0;
    const colourRoles = Array.from({ length: count }, (_, i) => `role.${i}`);
    const proxied = new Proxy(colourRoles, {
      get(target, prop, receiver) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) reads++;
        return Reflect.get(target, prop, receiver);
      },
    });
    const doc = { ...vocabulary, colourRoles: proxied, surfaceRoles: ["role.0"], tones: { muted: "role.1" } };
    expect(validateVocabulary(doc).ok).toBe(true);
    return reads;
  };
  const small = countReads(20);
  const large = countReads(80);
  expect(small).toBeGreaterThan(0);
  expect(large).toBeLessThanOrEqual(small * 5);
});

test("semantics_lists_live_regions", () => {
  expect(semantics).toEqual(expect.arrayContaining(["form", "group", "figure", "status", "alert"]));
  // The proof catalog declares its own copy, so it must stay equal to the library's fixed list.
  const layout = proofCatalog.definitions.find((d) => d.kind === "stack");
  expect(layout?.props).toMatchObject({ properties: { semantics: { enum: [...semantics] } } });
});

test("vocabulary_rejects_role_named_none", () => {
  const doc = { ...vocabulary, colourRoles: [...vocabulary.colourRoles, "none"] };
  rejects(doc, "invalid-document", "/colourRoles/2");
  expect(new Ajv2020({ strict: true }).compile(vocabularySchema)(doc)).toBe(false);
  expect(validateVocabulary({ ...vocabulary, colourRoles: [...vocabulary.colourRoles, "surface.none"] }).ok).toBe(true);
});

test("contrast_declarations_are_closed_bounded_and_schema_checked", () => {
  const pair = { foreground: "text.muted", background: "surface.base", minimum: 4.5 };
  const structural = new Ajv2020({ strict: true }).compile(vocabularySchema);
  const valid = {
    ...vocabulary,
    contrast: [{ ...pair, maximum: 7, description: "Body copy" }],
    contrastBase: "surface.base",
  };
  expect(validateVocabulary(valid).ok).toBe(true);
  expect(structural(valid)).toBe(true);
  for (const patch of [
    { minimum: NaN },
    { minimum: Infinity },
    { minimum: 0 },
    { minimum: 22 },
    { maximum: -Infinity },
    { maximum: 22 },
    { maximum: "7" },
    { lessThan: -1 },
    { lessThan: 0.5 },
    { lessThan: 256 },
    { lessThan: "0" },
    { description: "x".repeat(501) },
    { extra: true },
    { foreground: 3 },
  ]) {
    const doc = { ...vocabulary, contrast: [{ ...pair, ...patch }] };
    expect(validateVocabulary(doc).ok).toBe(false);
    expect(structural(doc)).toBe(false);
  }
  for (const contrast of [null, {}, Array(257).fill(pair)]) {
    const doc = { ...vocabulary, contrast };
    expect(validateVocabulary(doc).ok).toBe(false);
    expect(structural(doc)).toBe(false);
  }
  rejects({ ...vocabulary, contrast: [{ ...pair, foreground: "missing" }] }, "unknown-name", "/contrast/0/foreground");
  rejects({ ...vocabulary, contrast: [{ ...pair, background: "missing" }] }, "unknown-name", "/contrast/0/background");
  rejects({ ...vocabulary, contrast: [{ ...pair, maximum: 3 }] }, "invalid-document", "/contrast/0/maximum");
  for (const contrastBase of ["missing", "text.muted"])
    rejects({ ...vocabulary, contrastBase }, "unknown-name", "/contrastBase");
});

test("rejects_invalid_pair_ordering_graph", () => {
  const pair = { foreground: "text.muted", background: "surface.base", minimum: 1 };
  for (const contrast of [
    [{ ...pair, lessThan: 0 }],
    [{ ...pair, lessThan: 1 }],
    [
      { ...pair, lessThan: 1 },
      { ...pair, lessThan: 0 },
    ],
    [
      { ...pair, lessThan: 1 },
      { ...pair, lessThan: 2 },
      { ...pair, lessThan: 0 },
    ],
  ])
    expect(validateVocabulary({ ...vocabulary, contrast }).ok).toBe(false);
  expect(
    validateVocabulary({ ...vocabulary, contrast: [{ ...pair, lessThan: 1 }, pair, { ...pair, lessThan: 1 }] }).ok,
  ).toBe(true);
  const contrast = Array.from({ length: 256 }, (_, i) => (i === 255 ? pair : { ...pair, lessThan: i + 1 }));
  expect(validateVocabulary({ ...vocabulary, contrast }).ok).toBe(true);
});

test("layers_are_one_to_eight_unique_names", () => {
  expect(validateVocabulary({ ...vocabulary, layers: ["layer.base", "layer.pinned"] }).ok).toBe(true);
  rejects({ ...vocabulary, layers: [] }, "invalid-document", "/layers");
  rejects({ ...vocabulary, layers: ["layer.base", "layer.base"] }, "invalid-document", "/layers/1");
  rejects({ ...vocabulary, layers: Array.from({ length: 9 }, (_, i) => `layer.l${i}`) }, "invalid-document", "/layers");
  rejects({ ...vocabulary, layers: ["Layer;z"] }, "invalid-document", "/layers/0");
});

test("layer_ladder_changes_are_classified", () => {
  const base = proofCatalog as Catalog;
  const ladder = (...layers: string[]): Catalog => ({ ...base, vocabulary: { ...base.vocabulary, layers } });
  expect(classifyCatalogChange(base, ladder("layer.a")).level).toBe("minor");
  expect(classifyCatalogChange(ladder("layer.a", "layer.b"), ladder("layer.a")).level).toBe("major");
  expect(classifyCatalogChange(ladder("layer.a", "layer.b"), ladder("layer.b", "layer.a")).level).toBe("minor");
  expect(classifyCatalogChange(ladder("layer.a"), ladder("layer.a")).level).toBe("none");
});

test("densities_are_two_to_four_unique_names", () => {
  expect(validateVocabulary({ ...vocabulary, densities: ["comfortable", "compact"] }).ok).toBe(true);
  expect(validateVocabulary({ ...vocabulary, densities: ["spacious", "comfortable", "compact", "dense"] }).ok).toBe(
    true,
  );
  rejects({ ...vocabulary, densities: [] }, "invalid-document", "/densities");
  rejects({ ...vocabulary, densities: ["comfortable"] }, "invalid-document", "/densities");
  rejects({ ...vocabulary, densities: ["a", "b", "c", "d", "e"] }, "invalid-document", "/densities");
  rejects({ ...vocabulary, densities: ["compact", "compact"] }, "invalid-document", "/densities/1");
  rejects({ ...vocabulary, densities: ["comfortable", "Compact;x"] }, "invalid-document", "/densities/1");
});

test("density_changes_are_classified", () => {
  const base = proofCatalog as Catalog;
  const withDensities = (...densities: string[]): Catalog => ({
    ...base,
    vocabulary: { ...base.vocabulary, densities },
  });
  expect(classifyCatalogChange(base, withDensities("comfortable", "compact")).level).toBe("minor");
  expect(
    classifyCatalogChange(withDensities("comfortable", "compact"), withDensities("comfortable", "compact", "dense"))
      .level,
  ).toBe("minor");
  expect(
    classifyCatalogChange(withDensities("comfortable", "compact", "dense"), withDensities("comfortable", "compact"))
      .level,
  ).toBe("major");
  expect(classifyCatalogChange(withDensities("comfortable", "compact"), base).level).toBe("major");
  expect(
    classifyCatalogChange(withDensities("comfortable", "compact"), withDensities("compact", "comfortable")).level,
  ).toBe("major");
  expect(
    classifyCatalogChange(withDensities("comfortable", "compact"), withDensities("comfortable", "compact")).level,
  ).toBe("none");
});
