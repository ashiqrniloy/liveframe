import type { LiveframeError, Result } from "../errors.ts";
import { MAX_DIRECT_DEPENDENCIES } from "../formats/manifest.ts";
import { validateWidgetPackageShape, type WidgetPackage } from "../formats/package.ts";
import { freezeCopy } from "../internal.ts";
import { librarySpecifier, parseLibrarySpecifier } from "../runner-kit/link.ts";
import type { Template } from "../template/document.ts";
import { libraryUses } from "../template/link.ts";
import { bundleLinked, type LibraryUses } from "./bundle.ts";
import { canonicalJson, packageHash } from "./hash.ts";
import { checkTemplateLinks, exportsBySpecifier, indexLibraries, libraryKey } from "./libraries.ts";
import { checkLibraries, validatePackageInputs } from "./verify.ts";

type Install = Parameters<typeof validatePackageInputs>[1] & {
  /** Verified library packages a code draft may import as `liveframe:lib/<id>@<version>` (spec §7.3). */
  readonly libraries?: readonly WidgetPackage[];
};
type CodeDraft = {
  readonly files: Readonly<Record<string, string>>;
  readonly entry: string;
  readonly manifest: unknown;
  readonly scenarios: unknown;
};
type TemplateDraft = {
  readonly template: unknown;
  readonly manifest: unknown;
  readonly scenarios: unknown;
};

/** Hashes a validated package and freezes it; the hash walk is where a non-JSON value surfaces. */
export function seal(pkg: Omit<WidgetPackage, "hash">): Result<WidgetPackage> {
  try {
    return { ok: true, value: freezeCopy({ ...pkg, hash: packageHash(pkg) }) };
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return { ok: false, errors: [{ kind: "invalid-document", pointer: "", message: error.message }] };
  }
}

type Dependencies = NonNullable<WidgetPackage["manifest"]["dependencies"]>;

function problem(kind: LiveframeError["kind"], pointer: string, message: string): Result<never> {
  return { ok: false, errors: [{ kind, pointer, message }] };
}

/**
 * The pins `pack()` records for the libraries a bundle imported, ascending by id. A draft that
 * already lists dependencies must list exactly these: the pins come from the code, not the author.
 */
function pinsFor(
  uses: LibraryUses,
  libraries: ReadonlyMap<string, WidgetPackage>,
  declared: unknown,
): Result<Dependencies> {
  if (uses.size > MAX_DIRECT_DEPENDENCIES)
    return problem("limit-exceeded", "/manifest/dependencies", `Expected at most ${MAX_DIRECT_DEPENDENCIES} libraries`);
  const pins = [...uses.keys()]
    .map((specifier) => {
      const { id, version } = parseLibrarySpecifier(specifier) as { id: string; version: string };
      return { id, version, hash: (libraries.get(libraryKey(id, version)) as WidgetPackage).hash };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (new Set(pins.map((pin) => pin.id)).size !== pins.length)
    return problem("invalid-document", "/manifest/dependencies", "Expected one version of each library");
  if (declared !== undefined && canonicalJson(declared) !== canonicalJson(pins))
    return problem(
      "invalid-document",
      "/manifest/dependencies",
      "Expected dependencies to be the libraries the code imports; pack() records them",
    );
  return { ok: true, value: pins };
}

/**
 * A template draft: the pins are the supplied libraries its `<libraryId>/<Component>` uses name, one
 * version of each. The template is checked against the pins first, then the graph, then once more with
 * each imported component in place (spec §7.3).
 */
function packTemplate(draft: WidgetPackage, supplied: ReadonlyMap<string, WidgetPackage>, options: Install) {
  const uses = new Map<string, ReadonlySet<string>>();
  for (const [id, pointer] of libraryUses(draft.template as Template)) {
    const found = [...supplied.values()].filter((lib) => lib.manifest.id === id);
    if (found.length === 0)
      return problem("not-found", `/template${pointer}`, `No library package was supplied for ${id}`);
    if (found.length > 1)
      return problem("invalid-document", "/manifest/dependencies", "Expected one version of each library");
    const [lib] = found as [WidgetPackage];
    uses.set(librarySpecifier(id, lib.manifest.version), new Set());
  }
  const pins = pinsFor(uses, supplied, draft.manifest.dependencies);
  if (!pins.ok) return pins;
  const { dependencies: _, ...bare } = draft.manifest;
  const pkg = { ...draft, manifest: pins.value.length ? { ...bare, dependencies: pins.value } : bare };
  const linked = checkTemplateLinks(pkg as WidgetPackage & { readonly template: Template });
  if (!linked.ok) return linked;
  const inputs = validatePackageInputs(pkg, options);
  if (!inputs.ok) return inputs;
  if (pins.value.length) {
    const graph = checkLibraries(pkg, new Map(), supplied, options);
    if (!graph.ok) return graph;
    const typed = validatePackageInputs(pkg, options, supplied);
    if (!typed.ok) return typed;
  }
  return seal(pkg);
}

/**
 * Validate fixtures and hash one package without executing widget code. A code draft links source
 * files into one module; a template draft is validated against the install documents and never
 * transpiled. Its minimum expansion must fit `options.limits.nodes` (default 5,000).
 * The package holds exactly one of `code` and `template`.
 */
export function pack(input: CodeDraft | TemplateDraft, options: Install): Result<WidgetPackage> {
  const body = "template" in input ? { template: input.template } : { code: "" };
  const shape = validateWidgetPackageShape({
    format: "liveframe-package/1",
    manifest: input.manifest,
    scenarios: input.scenarios,
    ...body,
    hash: `sha256-${"0".repeat(64)}`,
  });
  if (!shape.ok) return shape;
  const supplied = indexLibraries(options.libraries ?? []);
  if (!supplied.ok) return supplied;
  if ("template" in input) return packTemplate(shape.value, supplied.value, options);
  const inputs = validatePackageInputs(shape.value, options);
  if (!inputs.ok) return inputs;
  const linked = bundleLinked({
    files: input.files,
    entry: input.entry,
    exports: inputs.value.manifest.exports ?? [],
    libraries: exportsBySpecifier(supplied.value),
  });
  if (!linked.ok) return linked;
  const { code, uses } = linked.value;
  const pins = pinsFor(uses, supplied.value, inputs.value.manifest.dependencies);
  if (!pins.ok) return pins;
  const { dependencies: _, ...bare } = inputs.value.manifest;
  const pkg = { ...inputs.value, manifest: pins.value.length ? { ...bare, dependencies: pins.value } : bare, code };
  const bounded = validateWidgetPackageShape(pkg);
  if (!bounded.ok) return bounded;
  if (pins.value.length) {
    const graph = checkLibraries(pkg, uses, supplied.value, options);
    if (!graph.ok) return graph;
  }
  return seal(pkg);
}
