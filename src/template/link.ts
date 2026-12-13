// Template libraries (spec §7.3, §7.6): a dependent names an imported component as
// `<libraryId>/<Component>`. Linking copies every imported component the template reaches into its own
// component table under `<id>@<version>/<Component>`, with the library's own `$use` names rewritten the
// same way, so validation and compilation run their one component-graph check over the whole graph.
import type { LiveframeError, Result } from "../errors.ts";
import type { Manifest } from "../formats/manifest.ts";
import type { WidgetPackage } from "../formats/package.ts";
import { at } from "../internal.ts";
import type { Template, TemplateComponent, TemplateNode } from "./document.ts";

/** Components per package, and own and imported together in one linked template (spec §7.6). */
const MAX_COMPONENTS = 64;

type Pins = Manifest["dependencies"];

/** Where an imported component came from, and the dependent's `$use` that first reached it. */
export type Origin = { readonly use: string; readonly library: string; readonly name: string };
export type Linked = { readonly template: Template; readonly origins: ReadonlyMap<string, Origin> };

const keyOf = (pkg: WidgetPackage): string => `${pkg.manifest.id}@${pkg.manifest.version}`;

function eachUse(node: TemplateNode, pointer: string, visit: (name: string, pointer: string) => void): void {
  if (typeof node.$use === "string") visit(node.$use, at(pointer, "$use"));
  for (const [i, child] of (node.children ?? []).entries()) eachUse(child, at(at(pointer, "children"), i), visit);
}

function ownComponents(template: Template): Readonly<Record<string, TemplateComponent>> {
  return Object.hasOwn(template, "components") ? (template.components ?? {}) : {};
}

/** The library ids a template's prefixed `$use` names name, each with the pointer of its first use. */
export function libraryUses(template: Template): ReadonlyMap<string, string> {
  const ids = new Map<string, string>();
  const visit = (name: string, pointer: string) => {
    const slash = name.indexOf("/");
    if (slash > 0 && !ids.has(name.slice(0, slash))) ids.set(name.slice(0, slash), pointer);
  };
  for (const [name, component] of Object.entries(ownComponents(template)))
    eachUse(component.root, at(at("/components", name), "root"), visit);
  eachUse(template.root, "/root", visit);
  return ids;
}

/**
 * Links a shape-checked template against the libraries its pins name (by `id@version`). A template
 * with no prefixed `$use` comes back as the same object. Each library must have the pinned hash
 * (`hash-mismatch`), be a template package (`invalid-document`) and export the name (`unknown-name`);
 * a problem inside a library is reported at the dependent's `$use` with the library pointer in the message.
 */
export function linkTemplate(
  template: Template,
  pins: Pins,
  libraries: ReadonlyMap<string, WidgetPackage>,
): Result<Linked> {
  if (libraryUses(template).size === 0) return { ok: true, value: { template, origins: new Map() } };
  const own = ownComponents(template);
  const imported: Record<string, TemplateComponent> = {};
  const origins = new Map<string, Origin>();
  const errors: LiveframeError[] = [];
  let count = Object.keys(own).length;

  const fail = (
    kind: LiveframeError["kind"],
    pointer: string,
    use: string,
    lib: string | undefined,
    wanted: string,
  ): undefined => {
    if (errors.length < 20)
      errors.push({
        kind,
        pointer: lib ? use : pointer,
        expected: wanted,
        message: `Expected ${wanted}${lib ? ` (library ${lib} at ${pointer})` : ""}`,
      });
  };

  /** The library a prefixed name inside `owner` (the dependent when undefined) names, checked against its pin. */
  const libraryFor = (name: string, owner: WidgetPackage | undefined, pointer: string, use: string) => {
    const where = owner && keyOf(owner);
    const [id, component] = name.split("/") as [string, string];
    const ownerPins = owner ? owner.manifest.dependencies : pins;
    const pin = ownerPins?.find((item) => item.id === id);
    if (!pin) {
      const named = (ownerPins ?? []).map((item) => item.id).join(", ") || "none";
      return fail("unknown-name", pointer, use, where, `a library this package depends on: ${named}`);
    }
    const key = `${pin.id}@${pin.version}`;
    const found = libraries.get(key);
    if (!found) return fail("not-found", pointer, use, where, `the library package ${key} to be supplied`);
    if (found.hash !== pin.hash) return fail("hash-mismatch", pointer, use, where, `${key} to match the pinned hash`);
    if (found.template === undefined)
      return fail("invalid-document", pointer, use, where, `${key} to be a template library`);
    if (!found.manifest.exports?.includes(component))
      return fail(
        "unknown-name",
        pointer,
        use,
        where,
        `a component ${key} exports: ${found.manifest.exports?.join(", ") || "none"}`,
      );
    return found;
  };

  /** The linked name for `name` as used inside `owner` (the dependent when undefined). */
  const resolve = (name: string, owner: WidgetPackage | undefined, pointer: string, use: string): string => {
    const slash = name.indexOf("/");
    if (slash < 0 && !owner) return name;
    const lib = slash < 0 ? owner : libraryFor(name, owner, pointer, use);
    if (!lib) return name;
    const component = name.slice(slash + 1);
    const key = keyOf(lib);
    const linked = `${key}/${component}`;
    if (origins.has(linked)) return linked;
    const components = ownComponents(lib.template as Template);
    const body = Object.hasOwn(components, component) ? components[component] : undefined;
    if (!body) {
      fail("unknown-name", pointer, use, owner && keyOf(owner), `a component declared in ${key}`);
      return name;
    }
    if (++count > MAX_COMPONENTS) {
      if (count === MAX_COMPONENTS + 1)
        errors.push({
          kind: "limit-exceeded",
          pointer: use,
          expected: `at most ${MAX_COMPONENTS} components, own and imported`,
          message: `Expected at most ${MAX_COMPONENTS} components, own and imported`,
        });
      return name;
    }
    origins.set(linked, { use, library: key, name: component });
    imported[linked] = {
      params: body.params,
      root: rewrite(body.root, lib, at(at("/components", component), "root"), use),
    };
    return linked;
  };

  const rewrite = (
    node: TemplateNode,
    owner: WidgetPackage | undefined,
    pointer: string,
    use?: string,
  ): TemplateNode => {
    const where = at(pointer, "$use");
    const $use = typeof node.$use === "string" ? resolve(node.$use, owner, where, use ?? where) : node.$use;
    const children = node.children?.map((child, i) => rewrite(child, owner, at(at(pointer, "children"), i), use));
    return { ...node, ...($use === node.$use ? {} : { $use }), ...(children ? { children } : {}) };
  };

  const components: Record<string, TemplateComponent> = {};
  for (const [name, component] of Object.entries(own))
    components[name] = { ...component, root: rewrite(component.root, undefined, at(at("/components", name), "root")) };
  const root = rewrite(template.root, undefined, "/root");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { template: { format: template.format, components: { ...components, ...imported }, root }, origins },
  };
}

/** Moves errors inside imported components to the dependent's `$use`, keeping the library pointer in the message. */
export function relocate(errors: readonly LiveframeError[], origins: ReadonlyMap<string, Origin>): LiveframeError[] {
  if (!origins.size) return [...errors];
  return errors.map((error) => {
    const match = /^\/components\/([^/]*)(.*)$/s.exec(error.pointer);
    const name = match?.[1]?.replaceAll("~1", "/").replaceAll("~0", "~");
    const origin = name === undefined ? undefined : origins.get(name);
    if (!origin) return error;
    const inner = `${at("/components", origin.name)}${match?.[2] ?? ""}`;
    return { ...error, pointer: origin.use, message: `${error.message} (library ${origin.library} at ${inner})` };
  });
}
