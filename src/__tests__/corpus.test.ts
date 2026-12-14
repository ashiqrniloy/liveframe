import { expect, test } from "bun:test";
import { compileValidator, type LiveframeError } from "../index.ts";
import { renderTemplate } from "../template/index.ts";
import { checkCase, FORMATS, type Format, loadCases } from "./corpus-cases.ts";
import { componentExpansion, hostileTemplateInputs, hostileTemplates } from "./fixtures/hostile-templates.ts";

/** Every kind a format validator can return, reviewed against the validator sources. */
const FORMAT_KINDS = {
  catalog: ["invalid-document", "unknown-name"],
  theme: ["invalid-document", "unknown-name", "insufficient-contrast"],
  "design-system": [
    "invalid-document",
    "unknown-name",
    "colour-outside-theme",
    "incomplete-design-system",
    "cyclic-extends",
  ],
  capabilities: ["invalid-document", "unknown-name", "limit-exceeded"],
  manifest: ["invalid-document", "catalog-mismatch", "unknown-name", "limit-exceeded"],
  "ui-tree": [
    "not-found",
    "unknown-name",
    "invalid-prop",
    "invalid-children",
    "unknown-component",
    "duplicate-key",
    "undeclared-event",
    "undeclared-action",
    "limit-exceeded",
  ],
  "tree-patch": ["stale-patch", "not-found", "invalid-document", "duplicate-key", "invalid-prop"],
  package: ["invalid-document", "limit-exceeded", "hash-mismatch", "forbidden-import"],
  "package-change": ["invalid-document", "undeclared-action", "unknown-name"],
  placement: ["invalid-document"],
  "placement-override": ["invalid-document"],
  "placement-rebase": ["invalid-document", "invalid-prop", "unknown-name"],
  "style-record": ["invalid-document"],
  served: ["invalid-document"],
  elements: [
    "not-found",
    "unknown-name",
    "invalid-prop",
    "invalid-children",
    "unknown-component",
    "missing-key",
    "duplicate-key",
    "undeclared-event",
    "undeclared-action",
    "limit-exceeded",
  ],
  template: [
    "invalid-document",
    "unknown-name",
    "invalid-prop",
    "invalid-children",
    "unknown-component",
    "missing-key",
    "duplicate-key",
    "undeclared-event",
    "undeclared-action",
    "limit-exceeded",
  ],
} satisfies Record<Format, readonly LiveframeError["kind"][]>;

/** Kinds produced by pack, render, store, preview or authoring code, never by a format validator. */
const NON_FORMAT_KINDS = [
  "transpile-failed",
  "version-conflict",
  "not-found",
  "host-element",
  "function-prop",
  "async-render",
  "render-failed",
  "not-admitted",
  "not-offered",
] as const;

function fail(label: string, message: string): never {
  throw new Error(`${label}: ${message}`);
}

const cases = await loadCases();

test("corpus_cases_match_validators", () => {
  expect(new Set(cases.map((corpusCase) => corpusCase.format))).toEqual(new Set(FORMATS));
  for (const corpusCase of cases) checkCase(corpusCase);
});

test("hostile_template_set_is_bounded", () => {
  const fixtures = {
    "expansion-over-node-limit": hostileTemplates.fanOut16,
    "use-chain-at-depth-limit": componentExpansion(16, 1),
    "use-chain-over-depth-limit": componentExpansion(17, 1),
    "string-doubling-then-slice": hostileTemplates.stringDoublingThenSlice,
  };
  for (const [name, doc] of Object.entries(fixtures)) {
    expect(cases.find((entry) => entry.label === `template/${name}.json`)?.doc).toEqual(doc);
  }
  const stringCase = cases.find((entry) => entry.label === "template/string-doubling-then-slice.json");
  if (!stringCase) fail("hostile template fixtures", "missing string-doubling-then-slice");
  expect(stringCase.render?.inputs).toEqual(hostileTemplateInputs);
  const { catalog, capabilities, manifest } = stringCase.support;
  const validator = compileValidator({
    catalog: catalog as never,
    capabilities: capabilities as never,
    manifest: manifest as never,
  });
  for (const [name, doc] of Object.entries(hostileTemplates)) {
    const result = renderTemplate(doc, hostileTemplateInputs, { validator, surfaceId: "corpus", revision: 1 });
    if (result.ok) fail(name, "expected to exhaust a default render budget");
    expect(result.errors).toEqual([
      expect.objectContaining({
        kind: "limit-exceeded",
        expected: name.startsWith("fanOut") ? "at most 5000 nodes" : "a template that fits limits.steps",
      }),
    ]);
  }
});

test("corpus_covers_every_validator_error_kind", async () => {
  const covered = new Set<string>();
  for (const corpusCase of cases)
    if (corpusCase.expect.ok === false)
      for (const error of corpusCase.expect.errors) covered.add(`${corpusCase.format}/${error.kind}`);
  for (const format of FORMATS)
    for (const kind of FORMAT_KINDS[format])
      expect(covered.has(`${format}/${kind}`), `${format} has no failing ${kind} case`).toBe(true);

  const source = await Bun.file(new URL("../errors.ts", import.meta.url)).text();
  const start = source.indexOf("readonly kind:");
  const end = source.indexOf(";", start);
  const declared = new Set([...source.slice(start, end).matchAll(/"([^"]+)"/g)].map((match) => match[1]));
  const classified = new Set<string>([...FORMATS.flatMap((format) => FORMAT_KINDS[format]), ...NON_FORMAT_KINDS]);
  expect(declared).toEqual(classified);
});
