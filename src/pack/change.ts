import type { LiveframeError, Result } from "../errors.ts";
import type { Capabilities, ObjectSchema } from "../formats/capabilities.ts";
import { type Change, compareSchemas } from "../formats/catalog.ts";
import { sameJson } from "../formats/json.ts";
import { NO_LOCAL } from "../formats/manifest.ts";
import type { WidgetPackage } from "../formats/package.ts";
import { at } from "../internal.ts";

/** How a schema changed: `breaking` when a value valid under the old one may be invalid under the new one. */
export type ChangeLevel = "none" | "compatible" | "breaking";
type Pin = { readonly version: string; readonly hash: string };
type Dependency = Pin & { readonly id: string };
type SchemaChange = { readonly level: ChangeLevel; readonly reasons: readonly string[] };

/**
 * What a package upgrade changes (spec §7.3), in three parts a host can route to different reviewers:
 * what the widget may do, what its stored values and callers must fit, and what only reads differently.
 * Names, flags, ids, versions, hashes, levels and reasons only; never a value from `meta`, scenarios or code.
 */
export type PackageChange = {
  readonly privilege: {
    readonly actionsAdded: readonly {
      readonly name: string;
      readonly confirm: boolean;
      readonly irreversible: boolean;
    }[];
    readonly actionsRemoved: readonly string[];
    readonly sourcesAdded: readonly { readonly alias: string; readonly source: string }[];
    readonly sourcesRemoved: readonly { readonly alias: string; readonly source: string }[];
    readonly sourcesRebound: readonly {
      readonly alias: string;
      readonly before: string;
      readonly after: string;
      readonly paramsChanged: boolean;
    }[];
    readonly navigate: "unchanged" | "added" | "removed";
    readonly dependenciesAdded: readonly Dependency[];
    readonly dependenciesRemoved: readonly Dependency[];
    readonly dependenciesRepinned: readonly { readonly id: string; readonly before: Pin; readonly after: Pin }[];
  };
  readonly contract: {
    readonly params: SchemaChange;
    readonly state: SchemaChange & { readonly migrateState: "declared" | "absent" };
    readonly context: SchemaChange;
    readonly local: SchemaChange;
    readonly urlState: { readonly added: readonly string[]; readonly removed: readonly string[] };
    readonly exports: { readonly added: readonly string[]; readonly removed: readonly string[] };
  };
  readonly content: {
    readonly code: boolean;
    readonly scenarios: boolean;
    readonly description: boolean;
    readonly meta: boolean;
    readonly initialState: boolean;
    readonly initialLocal: boolean;
  };
};

const MAX_ERRORS = 20;

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (names: Iterable<string>) => [...names].sort(byCodeUnit);
const without = (names: readonly string[], drop: readonly string[]) =>
  sorted(new Set(names.filter((name) => !drop.includes(name))));

/** The levels `classifyCatalogChange` gives props, through the same comparison (`compareSchemas`). */
function compareSchema(before: ObjectSchema, after: ObjectSchema, name: string): SchemaChange {
  if (sameJson(before, after)) return { level: "none", reasons: [] };
  let breaking = false;
  const reasons: string[] = [];
  const change: Change = (major, reason) => {
    breaking ||= major;
    reasons.push(reason);
  };
  compareSchemas(before, after, name, change);
  return { level: breaking ? "breaking" : "compatible", reasons: sorted(reasons) };
}

/** Rejections: two different widgets, and what `next` asks that the capabilities do not declare (as at install). */
function check(prev: WidgetPackage, next: WidgetPackage, capabilities: Capabilities): LiveframeError[] {
  const errors: LiveframeError[] = [];
  const reject = (kind: LiveframeError["kind"], pointer: string, message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ kind, pointer, message });
  };
  for (const key of ["id", "catalogId"] as const)
    if (prev.manifest[key] !== next.manifest[key])
      reject("invalid-document", `/manifest/${key}`, `Both packages must have the same ${key}`);
  for (const [i, name] of next.manifest.actions.entries())
    if (!Object.hasOwn(capabilities.actions, name))
      reject("undeclared-action", `/manifest/actions/${i}`, "Undeclared action");
  for (const [alias, entry] of Object.entries(next.manifest.sources))
    if (!Object.hasOwn(capabilities.sources, entry.source))
      reject("unknown-name", `${at("/manifest/sources", alias)}/source`, "Undeclared source");
  return errors;
}

function privilege(prev: WidgetPackage["manifest"], next: WidgetPackage["manifest"], capabilities: Capabilities) {
  const flags = (name: string) => {
    const action = capabilities.actions[name];
    return { name, confirm: action?.confirm === true, irreversible: action?.irreversible === true };
  };
  const binding = (sources: typeof prev.sources) => (alias: string) => ({
    alias,
    source: (sources[alias] as (typeof sources)[string]).source,
  });
  const prevAliases = Object.keys(prev.sources);
  const nextAliases = Object.keys(next.sources);
  const sourcesRebound = sorted(prevAliases.filter((alias) => Object.hasOwn(next.sources, alias))).flatMap((alias) => {
    const before = prev.sources[alias] as (typeof prev.sources)[string];
    const after = next.sources[alias] as (typeof next.sources)[string];
    const paramsChanged = !sameJson(before.params, after.params);
    return before.source === after.source && !paramsChanged
      ? []
      : [{ alias, before: before.source, after: after.source, paramsChanged }];
  });
  const pins = (manifest: typeof prev) => new Map((manifest.dependencies ?? []).map((d) => [d.id, d]));
  const prevPins = pins(prev);
  const nextPins = pins(next);
  const pin = (d: Dependency): Dependency => ({ id: d.id, version: d.version, hash: d.hash });
  const only = (from: Map<string, Dependency>, other: Map<string, Dependency>) =>
    sorted([...from.keys()].filter((id) => !other.has(id))).map((id) => pin(from.get(id) as Dependency));
  const dependenciesRepinned = sorted([...prevPins.keys()].filter((id) => nextPins.has(id))).flatMap((id) => {
    const before = prevPins.get(id) as Dependency;
    const after = nextPins.get(id) as Dependency;
    return before.version === after.version && before.hash === after.hash
      ? []
      : [
          {
            id,
            before: { version: before.version, hash: before.hash },
            after: { version: after.version, hash: after.hash },
          },
        ];
  });
  const navigated = [prev.navigate === true, next.navigate === true];
  return {
    actionsAdded: without(next.actions, prev.actions).map(flags),
    actionsRemoved: without(prev.actions, next.actions),
    sourcesAdded: without(nextAliases, prevAliases).map(binding(next.sources)),
    sourcesRemoved: without(prevAliases, nextAliases).map(binding(prev.sources)),
    sourcesRebound,
    navigate: navigated[0] === navigated[1] ? "unchanged" : navigated[1] ? "added" : "removed",
    dependenciesAdded: only(nextPins, prevPins),
    dependenciesRemoved: only(prevPins, nextPins),
    dependenciesRepinned,
  } as const;
}

function contract(prev: WidgetPackage["manifest"], next: WidgetPackage["manifest"]): PackageChange["contract"] {
  const names = (before: readonly string[] = [], after: readonly string[] = []) => ({
    added: without(after, before),
    removed: without(before, after),
  });
  return {
    params: compareSchema(prev.params, next.params, "params"),
    state: {
      ...compareSchema(prev.state, next.state, "state"),
      migrateState: next.migrateState === undefined ? "absent" : "declared",
    },
    context: compareSchema(prev.context, next.context, "context"),
    local: compareSchema(prev.local ?? NO_LOCAL, next.local ?? NO_LOCAL, "local"),
    urlState: names(prev.urlState, next.urlState),
    exports: names(prev.exports, next.exports),
  };
}

/**
 * Classifies an upgrade from `prev` to `next`, two packages of one widget the caller verified, against the
 * host's `capabilities` (spec §7.3). Every action and source `next` adds is reported, with the `confirm` and
 * `irreversible` flags the capabilities give each added action. A schema is `breaking` when a value valid
 * under `prev` may be invalid under `next`. Classifies only: approval is the app's. Runs no widget code.
 */
export function classifyPackageChange(
  prev: WidgetPackage,
  next: WidgetPackage,
  capabilities: Capabilities,
): Result<PackageChange> {
  const errors = check(prev, next, capabilities);
  if (errors.length) return { ok: false, errors };
  const a = prev.manifest;
  const b = next.manifest;
  return {
    ok: true,
    value: {
      privilege: privilege(a, b, capabilities),
      contract: contract(a, b),
      content: {
        code: prev.code !== next.code || !sameJson(prev.template, next.template),
        scenarios: !sameJson(prev.scenarios, next.scenarios),
        description: a.description !== b.description,
        meta: !sameJson(a.meta, b.meta),
        initialState: !sameJson(a.initialState, b.initialState),
        initialLocal: !sameJson(a.initialLocal, b.initialLocal),
      },
    },
  };
}
