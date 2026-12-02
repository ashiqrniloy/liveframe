import { expect, test } from "bun:test";
import {
  type Capabilities,
  type Catalog,
  checkValue,
  classifyCatalogChange,
  compileValidator,
  type LanguageSchema,
  str,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../index.ts";
import { generate, generateDigest, generateElementsSchema, generateTemplateSchema } from "../sdk/gen.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogDocument from "./fixtures/proof/catalog.json" with { type: "json" };

const names = ["check", "close", "alert", "chevron-down"];
const icon = str({ maxLength: 128, icon: true });

/** The proof catalog with `icon.name` and `button.icon` on the icon form, and `icons` (or none) declared. */
function iconDocument(icons: readonly string[] | null = names, schema: LanguageSchema = icon): Catalog {
  const doc = structuredClone(catalogDocument) as unknown as Catalog;
  for (const [kind, prop] of [
    ["icon", "name"],
    ["button", "icon"],
  ] as const) {
    const definition = doc.definitions.find((d) => d.kind === kind);
    if (!definition) throw new Error(`Expected ${kind}`);
    (definition.props.properties as Record<string, LanguageSchema>)[prop] = schema;
  }
  if (icons) Object.assign(doc.vocabulary, { icons });
  return doc;
}

function iconCatalog(icons: readonly string[] = names): Catalog {
  const result = validateCatalog(iconDocument(icons));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function check(catalog: Catalog, root: unknown) {
  const validator = compileValidator({
    catalog,
    capabilities: capabilities as Capabilities,
    manifest: { ...manifest, catalogId: catalog.catalogId },
  });
  return validator.validateTree({
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "s",
    revision: 1,
    root,
  } as never);
}

test("unknown_icon_name_fails_validation", () => {
  const catalog = iconCatalog();
  const glyph = (name: string) => ({ id: "root", kind: "icon", props: { name } });
  expect(check(catalog, glyph("check")).ok).toBe(true);
  expect(check(catalog, glyph("chek"))).toMatchObject({
    ok: false,
    errors: [
      {
        kind: "invalid-prop",
        pointer: "/root/props/name",
        expected: "a declared icon name (nearest: check)",
      },
    ],
  });
  expect(check(catalog, glyph("spaceship"))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/root/props/name", expected: "a declared icon name" }],
  });
  // The pattern the old prop carried no longer decides anything: a well-formed name still has to be declared.
  const button = { id: "root", kind: "button", props: { label: "Save", icon: "chevron-dwn" } };
  expect(check(catalog, button)).toMatchObject({
    ok: false,
    errors: [{ pointer: "/root/props/icon", expected: "a declared icon name (nearest: chevron-down)" }],
  });
  // Over-long values fail on length alone, without an edit-distance search.
  expect(check(catalog, glyph("x".repeat(129)))).toMatchObject({
    ok: false,
    errors: [{ pointer: "/root/props/name", expected: "string of at most 128 characters" }],
  });
});

test("icon_form_without_declared_icons_is_invalid_document", () => {
  expect(validateCatalog(iconDocument(null))).toMatchObject({
    ok: false,
    errors: [
      { kind: "invalid-document", pointer: "/definitions/9/props/properties/name/icon" },
      { kind: "invalid-document", pointer: "/definitions/12/props/properties/icon/icon" },
    ],
  });
  // Beside enum, pattern or url, the form is refused at its keyword.
  for (const extra of [{ enum: ["check"] }, { pattern: "^c" }, { url: { schemes: ["https"] } }])
    expect(validateCatalog(iconDocument(names, { ...icon, ...extra } as LanguageSchema))).toMatchObject({
      ok: false,
      errors: [
        { kind: "invalid-document", pointer: "/definitions/9/props/properties/name/icon" },
        { kind: "invalid-document", pointer: "/definitions/12/props/properties/icon/icon" },
      ],
    });
  // The vocabulary list is bounded and closed.
  for (const icons of [[], ["check", "check"], ["-dash"], ["a".repeat(129)]])
    expect(validateCatalog(iconDocument(icons)).ok).toBe(false);
  expect(validateCatalog(iconDocument(Array.from({ length: 1024 }, (_, i) => `i${i}`))).ok).toBe(true);
  expect(validateCatalog(iconDocument(Array.from({ length: 1025 }, (_, i) => `i${i}`))).ok).toBe(false);
});

test("icon_form_is_refused_outside_definition_props", () => {
  const doc = iconDocument();
  const stack = doc.definitions.find((d) => d.kind === "stack");
  Object.assign(stack ?? {}, {
    events: { onPick: { carries: { array: { items: icon, maxItems: 2 } }, description: "Picked icons." } },
  });
  expect(validateCatalog(doc)).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/definitions/1/events/onPick/carries/array/items/icon" }],
  });
  const actions = (capabilities as Capabilities).actions;
  const [name, action] = Object.entries(actions)[0] ?? [];
  if (!name || !action) throw new Error("Expected an action");
  const withIcon = { ...action, args: { ...action.args, properties: { ...action.args.properties, glyph: icon } } };
  expect(validateCapabilities({ ...capabilities, actions: { ...actions, [name]: withIcon } }).ok).toBe(false);
  const state = { ...manifest.state, properties: { ...manifest.state.properties, glyph: icon } };
  const context = { catalog: doc, capabilities: capabilities as Capabilities };
  expect(validateManifest({ ...manifest, state }, context).ok).toBe(false);
  // A bare value check has no vocabulary to name, so the form is not a schema there.
  expect(checkValue(icon as LanguageSchema, "check")).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/icon" }],
  });
});

test("icon_changes_classify_catalog_changes", () => {
  const base = iconCatalog();
  const more = iconCatalog([...names, "plus"]);
  expect(classifyCatalogChange(base, more)).toEqual({ level: "minor", reasons: ["vocabulary icons plus added"] });
  expect(classifyCatalogChange(more, base)).toEqual({ level: "major", reasons: ["vocabulary icons plus removed"] });
  const plain = validateCatalog(catalogDocument);
  if (!plain.ok) throw new Error("Expected the proof catalog");
  const adopted = classifyCatalogChange(plain.value, base);
  expect(adopted.level).toBe("major");
  expect(adopted.reasons).toContain("kind icon.name icon changed");
  expect(adopted.reasons).toContain("kind button.icon icon changed");
});

test("icon_form_narrows_generated_types_schemas_and_digest", () => {
  const catalog = iconCatalog();
  const source = generate(catalog);
  expect(source).toContain('type _Icon = "check" | "close" | "alert" | "chevron-down";');
  expect(source).toContain("readonly name: _Icon;");
  expect(source).toContain("readonly icon?: _Icon;");
  expect(generate(catalogDocument as unknown as Catalog)).not.toContain("_Icon");
  const enumOf = (schema: string) => JSON.stringify(JSON.parse(schema)).includes(`"enum":${JSON.stringify(names)}`);
  expect(enumOf(generateElementsSchema(catalog))).toBe(true);
  expect(enumOf(generateTemplateSchema(catalog))).toBe(true);
  expect(generateElementsSchema(catalog)).not.toContain('"icon": true');
  const digest = generateDigest(catalog);
  expect(digest).toContain("An `icon` prop takes one of: check, close, alert, chevron-down.");
  expect(digest).toContain("name: icon");
  // Over its budget the digest names the count and the first names before it fails.
  const many = iconCatalog(Array.from({ length: 1024 }, (_, i) => `glyph-${i}`));
  const full = generateDigest(many);
  const short = generateDigest(many, { budget: full.length - 1 });
  expect(short).toContain("An `icon` prop takes one of 1024 declared names, the first 16 being: glyph-0, glyph-1,");
  expect(() => generateDigest(many, { budget: short.length - 1 })).toThrow();
});
