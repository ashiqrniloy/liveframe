import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compileValidator, type LiveframeError, type ValidateTreeOptions } from "../index.ts";
import { isKeyPath } from "../validate/structure.ts";
import { keyPathGrammar, seededBrokenTrees, seededIds } from "./fixtures/broken-ids.ts";
import * as numeric from "./fixtures/numeric-events.ts";

test("numeric_bind_and_set_state_compatibility", () => {
  for (const event of ["onNumber", "onInteger"]) {
    for (const [key, valid] of [
      ["number", true],
      ["integer", event === "onInteger"],
      ["reason", false],
    ] as const) {
      const result = numeric.validator.validateTree(numeric.numericTree(event, { type: "setState", key }));
      expect(result.ok).toBe(valid);
      if (!result.ok)
        expect(result.errors).toContainEqual(
          expect.objectContaining({ kind: "invalid-prop", pointer: `/root/events/${event}/value` }),
        );
    }
    for (const name of ["numbers.commit", "integers.commit"]) {
      expect(
        numeric.validator.validateTree(numeric.numericTree(event, { type: "action", name, args: {}, bind: "value" }))
          .ok,
      ).toBe(name === "numbers.commit" || event === "onInteger");
    }
  }
});

test("bind_number_into_string_fails", () => {
  const result = numeric.validator.validateTree(
    numeric.numericTree("onNumber", { type: "action", name: "tasks.escalate", args: { id: "task" }, bind: "reason" }),
  );
  expect(result.ok).toBe(false);
  if (!result.ok)
    expect(result.errors).toContainEqual(
      expect.objectContaining({ kind: "invalid-prop", pointer: "/root/events/onNumber/bind" }),
    );
});

import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import proof from "./fixtures/proof/agent-home.tree.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalog from "./fixtures/proof/catalog.json" with { type: "json" };
import handleCapabilities from "../../conformance/corpus/common/handle-capabilities.json" with { type: "json" };
import handleCatalog from "../../conformance/corpus/common/handle-catalog.json" with { type: "json" };
import handleManifest from "../../conformance/corpus/common/handle-manifest.json" with { type: "json" };
import slotCatalog from "../../conformance/corpus/common/slot-catalog.json" with { type: "json" };

// Exact bullets make additions AND edits to §10 require an explicit coverage review.
const rules = {
  kind: "every `kind` exists in the catalog",
  props: "props match their schemas, and strings and arrays are bounded",
  structure:
    "children match the definition, and each node sits under a kind its definition's `parents` lists (the root under none), and style props are declared and in range; a dimension that names a design value (`space.*`, `radius.*`, `size.*`, a breakpoint) fails when the app did not declare that name",
  variant: "variants exist",
  handle:
    "a `handle` prop (§5) holds exactly `{ $handle, of }`, a token of 1 to 512 characters and an `of` that names a resource of the form's kind which the manifest's sources and actions name; anything else is `invalid-prop` at the prop, with `expected` naming the kind, and for a resource of the wrong kind naming its kind (\"a handle whose of names a declared collection resource; documents.upload is a file resource\"). The check is one branch of the compiled prop check, so a kind with no handle prop pays nothing for it",
  icon: 'an `icon` prop (§5) names one of the catalog\'s `vocabulary.icons`; anything else is `invalid-prop` at the prop, with `expected` "a declared icon name" followed by up to three declared names within two edits, nearest first (`a declared icon name (nearest: check)`)',
  expressions:
    "`when` and `bind` expressions, `setLocal` intents and intent `local` writes and `fromLocal` reads are well formed, bounded and fit the manifest's `local` schema and the kind's props, and read only the `local`, `self` and `shown` roots (§8)",
  navigate:
    "a `navigate` appears only when the manifest opts in, and its `to` passes `capabilities.navigation`, narrowed by `urlHosts` (§8)",
  intent:
    "event names are declared, `setState` keys exist in the state schema and their values match it, action names are in the manifest, action args match the action's schema in the app's capabilities, a scalar or array `bind` names a compatible argument, implicit array `setState` names a compatible key, and object `bindAll` and implicit object `setState` satisfy the structural fit rule (§8)",
  id: "ids are unique and key-derived",
  focus: "a tree's `focus` names a node of the tree that is always rendered, with no `when` on it or an ancestor (§9)",
  keys: 'a node\'s `keys` holds 1 to 8 entries; each chord is in the grammar (§9) and each entry is closed, else `invalid-prop` at `/…/keys/<chord>` or below; `event` is in the node\'s own `events` (`undeclared-event`) and its definition carries `"none"` (`invalid-prop`: a key supplies no value). A tree holds at most 64 shortcuts (`limit-exceeded` at the 65th). Two nodes that both always render (no `when` on either or an ancestor) may not hold the same chord at scope `"surface"`: `invalid-prop` at the later entry, with `mod+x` and `ctrl+x` counted as one chord, since off Apple platforms both are Control. A gated node\'s chord is not a certain conflict; the surface settles any that remain on screen (§11)',
  drag: "a node's `drag` is on a `draggable` kind and is closed, with a payload as §9 says, else `invalid-prop` at `/…/drag`; a node's `drop` is closed, with `accepts` 1 to 8 distinct types, and its `event` is one of the node's own events with the drop role, else `invalid-prop` at `/…/drop` or below. A tree holds at most 512 drag sources (`limit-exceeded` at the 513th). Every source whose type some drop target accepts offers a value that fits that drop event's `carries`, else `invalid-prop` at the source's `/…/drag/value`: a payload no drop could carry is a dead pairing",
  slot: "slot nodes (§9) have distinct names, else `invalid-prop` at the later node's `/…/props/name`, and a tree holds at most 32 of them (`limit-exceeded` at the 33rd node). The rule runs only for a catalog with a slot kind",
  limits:
    "limits hold: node count (default 5,000), depth (default 64), and tree size in bytes (default 1 MiB), all configurable. Tree size is the UTF-8 length of the tree's `JSON.stringify` output, counted during the walk without serialising. String bounds count code points. The runner adds a time limit (§7.5)",
  urlHosts:
    "with the compile option `urlHosts` (at most 64 entries in the `hosts` grammar of §5, else `invalid-document` at `/urlHosts`), every `url` rule in catalog props and the manifest's `params`, `state`, `context` and `data` schemas also requires a value with a scheme to name a listed host in the strict form. A rule's own `hosts` is intersected, never widened; `urlHosts: []` allows no value with a scheme; relative references stay governed by `relative`. The list is the deployment's (the app's), part of the validator's cache key, and absent from generated JSON Schemas",
} as const;

const validator = compileValidator({ catalog, capabilities, manifest });
const limited = compileValidator({ catalog, capabilities, manifest: { ...manifest, actions: [] } });
/** The proof catalog with `text` draggable and a `box` drop event carrying an integer. */
const dragging = compileValidator({
  catalog: {
    ...catalog,
    definitions: catalog.definitions.map((definition) =>
      definition.kind === "text"
        ? { ...definition, draggable: true }
        : definition.kind === "box"
          ? {
              ...definition,
              events: { onDrop: { carries: "integer", role: "drop", description: "A row was dropped." } },
            }
          : definition,
    ),
  },
  capabilities,
  manifest,
});
/** The proof catalog with the corpus slot kind `region`. */
const slotted = compileValidator({
  catalog: {
    ...catalog,
    definitions: [...catalog.definitions, ...slotCatalog.definitions.filter((definition) => definition.slot)],
  },
  capabilities,
  manifest,
});
const region = (id: string, name: string) => node("region", { name }, { id });
const node = (kind = "stack", props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id: "root",
  kind,
  props,
  ...extra,
});
const tree = (root = node()) => ({ ...proof, root });
const event = (intent: unknown, kind = "button", name = "onPress") =>
  tree(node(kind, { label: "Test" }, { events: { [name]: intent } }));
const action = { type: "action", name: "tasks.escalate", args: { id: "task" }, bind: "reason" };
const child = (id = "root/child", kind = "stack") => node(kind, {}, { id });

type Row = {
  rule: keyof typeof rules;
  name: string;
  /** Normative source, including the §8–§9 intent clauses exercised by this row. */
  source: string;
  input: unknown;
  kind: LiveframeError["kind"];
  nodeId: string;
  pointer: string;
  expected: readonly string[];
  options?: ValidateTreeOptions;
  validator?: typeof validator;
};

/** The proof catalog with `icon.name` on the icon form and three declared names. */
const iconCatalog = {
  ...catalog,
  vocabulary: { ...catalog.vocabulary, icons: ["check", "close", "alert"] },
  definitions: catalog.definitions.map((d) =>
    d.kind === "icon"
      ? {
          ...d,
          props: {
            ...d.props,
            properties: { ...d.props.properties, name: { type: "string", maxLength: 128, icon: true } },
          },
        }
      : d,
  ),
};

const rows: readonly Row[] = [
  {
    rule: "handle",
    name: "handle of the wrong resource kind",
    source: "docs/spec.md:1562",
    input: {
      format: "liveframe/1",
      catalogId: "corpus.ui@1",
      surfaceId: "handles",
      revision: 1,
      root: {
        id: "root",
        kind: "pagedRows",
        props: { label: "Audit", rows: { $handle: "t", of: "documents.upload" } },
      },
    },
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/rows",
    expected: ["documents.upload is a file resource"],
    validator: compileValidator({
      catalog: handleCatalog,
      capabilities: handleCapabilities,
      manifest: handleManifest,
    }),
  },
  {
    rule: "icon",
    name: "undeclared icon name",
    source: "docs/spec.md:1527",
    input: tree(node("icon", { name: "chek" })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/name",
    expected: ["a declared icon name (nearest: check)"],
    validator: compileValidator({ catalog: iconCatalog, capabilities, manifest }),
  },
  {
    rule: "urlHosts",
    name: "off-list host under a deployment's urlHosts",
    source: "docs/spec.md:1415",
    input: tree(node("image", { src: "https://evil.example/x.png", alt: "x" })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/src",
    expected: ["deployment allows", "assets.example"],
    validator: compileValidator({ catalog, capabilities, manifest, urlHosts: ["assets.example"] }),
  },
  {
    rule: "kind",
    name: "unknown primitive",
    source: "docs/spec.md:484",
    input: tree(node("missing")),
    kind: "unknown-component",
    nodeId: "root",
    pointer: "/root/kind",
    expected: ["catalog kind:", "stack", "button"],
  },
  {
    rule: "props",
    name: "wrong prop type",
    source: "docs/spec.md:485",
    input: tree(node("button", { label: 1 })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/label",
    expected: ["string", "80"],
  },
  {
    rule: "props",
    name: "missing required prop",
    source: "docs/spec.md:485",
    input: tree(node("button")),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/label",
    expected: ['"label"', "required"],
  },
  {
    rule: "props",
    name: "unknown prop",
    source: "docs/spec.md:485",
    input: tree(node("button", { label: "Test", extra: true })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/extra",
    expected: ["one of:", "label", "disabled"],
  },
  {
    rule: "props",
    name: "string code-point bound",
    source: "docs/spec.md:485,490",
    input: tree(node("button", { label: "😀".repeat(81) })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/label",
    expected: ["80", "characters"],
  },
  {
    rule: "props",
    name: "array bound",
    source: "docs/spec.md:485",
    input: tree(
      node("select", { label: "Test", options: Array.from({ length: 101 }, () => ({ label: "Test", value: "test" })) }),
    ),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/options",
    expected: ["100", "items"],
  },
  {
    rule: "props",
    name: "nested array item schema",
    source: "docs/spec.md:485",
    input: tree(node("select", { label: "Test", options: [{ label: "Test", value: 1 }] })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/options/0/value",
    expected: ["string", "128"],
  },
  {
    rule: "props",
    name: "array type includes its bound",
    source: "docs/spec.md:485",
    input: tree(node("select", { label: "Test", options: "invalid" })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/options",
    expected: ["array", "100", "items"],
  },
  {
    rule: "props",
    name: "object type includes its fields",
    source: "docs/spec.md:485",
    input: tree(node("button", {}, { props: [] })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props",
    expected: ["object", "label", "disabled"],
  },
  {
    rule: "props",
    name: "integer range",
    source: "docs/spec.md:485",
    input: tree(node("heading", { text: "Test", level: 7 })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/level",
    expected: ["<= 6"],
  },
  {
    rule: "props",
    name: "string pattern",
    source: "docs/spec.md:485",
    input: tree(node("icon", { name: "bad icon" })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/props/name",
    expected: ["matching", "^[a-zA-Z0-9]"],
  },
  {
    rule: "structure",
    name: "children forbidden",
    source: "docs/spec.md:486",
    input: tree(node("text", { text: "Test" }, { children: [child()] })),
    kind: "invalid-children",
    nodeId: "root",
    pointer: "/root/children",
    expected: ["no children"],
  },
  {
    rule: "structure",
    name: "child kind restricted",
    source: "docs/spec.md:486",
    input: tree(node("menu", { label: "Test" }, { children: [child()] })),
    kind: "invalid-children",
    nodeId: "root/child",
    pointer: "/root/children/0/kind",
    expected: ["menuItem"],
  },
  {
    rule: "structure",
    name: "parent kind restricted",
    source: "docs/spec.md:149,1494",
    input: tree(node("stack", {}, { children: [node("menuItem", { label: "Stray" }, { id: "root/child" })] })),
    kind: "invalid-children",
    nodeId: "root/child",
    pointer: "/root/children/0",
    expected: ["a child of menu"],
    validator: compileValidator({
      catalog: {
        ...catalog,
        definitions: catalog.definitions.map((d) => (d.kind === "menuItem" ? { ...d, parents: ["menu"] } : d)),
      },
      capabilities,
      manifest,
    }),
  },
  {
    rule: "structure",
    name: "minimum children",
    source: "docs/spec.md:486",
    input: tree(node("menu", { label: "Test" })),
    kind: "invalid-children",
    nodeId: "root",
    pointer: "/root/children",
    expected: ["at least 1", "menuItem"],
  },
  {
    rule: "structure",
    name: "maximum children",
    source: "docs/spec.md:486",
    input: tree(
      node(
        "menu",
        { label: "Test" },
        {
          children: Array.from({ length: 101 }, (_, i) =>
            node("menuItem", { label: "Test" }, { id: `root/item:${i}` }),
          ),
        },
      ),
    ),
    kind: "invalid-children",
    nodeId: "root",
    pointer: "/root/children",
    expected: ["between 1 and 100", "menuItem"],
  },
  {
    rule: "structure",
    name: "undeclared style prop",
    source: "docs/spec.md:486",
    input: tree(node("button", { label: "Test" }, { style: { gap: "space.1" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/gap",
    expected: ["width", "grow", "align"],
  },
  {
    rule: "structure",
    name: "numeric style bound",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { grow: 101 } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/grow",
    expected: ["0 to 100"],
  },
  {
    rule: "structure",
    name: "undeclared space",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { gap: "space.missing" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/gap",
    expected: ["one of:", "space.0"],
  },
  {
    rule: "structure",
    name: "undeclared size",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { width: "size.missing" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/width",
    expected: ["size.rail", "0 to 100"],
  },
  {
    rule: "structure",
    name: "undeclared radius",
    source: "docs/spec.md:486",
    input: tree(node("box", {}, { style: { radius: "radius.missing" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/radius",
    expected: ["one of:", "full"],
  },
  {
    rule: "structure",
    name: "undeclared breakpoint",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { gap: { base: "space.0", "bp.missing": "space.0" } } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/gap/bp.missing",
    expected: ["base first", "bp.md"],
  },
  {
    rule: "structure",
    name: "responsive base required",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { gap: { "bp.md": "space.0" } } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/gap",
    expected: ["base first", "bp.md"],
  },
  {
    rule: "structure",
    name: "colour outside role (law 3)",
    source: "docs/spec.md:486",
    input: tree(node("box", {}, { style: { surface: "#ff0000" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/surface",
    expected: ["one of:", "surface.base"],
  },
  {
    rule: "structure",
    name: "raw CSS (law 3)",
    source: "docs/spec.md:486",
    input: tree(node("stack", {}, { style: { width: "calc(100% - 1px)" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/style/width",
    expected: ["declared space or size", "0 to 100"],
  },
  {
    rule: "variant",
    name: "undeclared variant",
    source: "docs/spec.md:487",
    input: tree(node("button", { label: "Test" }, { variant: "loud" })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/variant",
    expected: ["one of: default, primary, danger, ghost"],
  },
  {
    rule: "intent",
    name: "undeclared event",
    source: "docs/spec.md:488",
    input: event({ type: "setState", key: "filter", value: "all" }, "button", "onMissing"),
    kind: "undeclared-event",
    nodeId: "root",
    pointer: "/root/events/onMissing",
    expected: ["onPress"],
  },
  {
    rule: "intent",
    name: "one intent per event",
    source: "docs/spec.md:441,488",
    input: event([{ type: "setState", key: "filter", value: "all" }]),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress",
    expected: ["one setState or action intent"],
  },
  {
    rule: "intent",
    name: "intent type",
    source: "docs/spec.md:468,488",
    input: event({ type: "script" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/type",
    expected: ["setState or action"],
  },
  {
    rule: "intent",
    name: "state key",
    source: "docs/spec.md:469,488",
    input: event({ type: "setState", key: "missing", value: "all" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/key",
    expected: ["filter", "reason"],
  },
  {
    rule: "intent",
    name: "state value",
    source: "docs/spec.md:469,488",
    input: event({ type: "setState", key: "filter", value: "missing" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/value",
    expected: ["one of: all, decisions, tasks, alerts"],
  },
  {
    rule: "intent",
    name: "absent state value needs carrying event",
    source: "docs/spec.md:469,488",
    input: event({ type: "setState", key: "filter" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/value",
    expected: ["explicit string", "event carrying string"],
  },
  {
    rule: "intent",
    name: "state carry type mismatch",
    source: "docs/spec.md:442,469,488",
    input: event({ type: "setState", key: "filter" }, "checkbox", "onChange"),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onChange/value",
    expected: ["explicit string", "event carrying string"],
  },
  {
    rule: "intent",
    name: "undeclared action (law 4)",
    source: "docs/spec.md:443,488",
    input: event({ type: "action", name: "missing", args: {} }),
    kind: "undeclared-action",
    nodeId: "root",
    pointer: "/root/events/onPress/name",
    expected: ["action in the manifest:", "tasks.claim"],
  },
  {
    rule: "intent",
    name: "capability alone grants no authority (law 4)",
    source: "docs/spec.md:443,488",
    input: event({ type: "action", name: "tasks.claim", args: { id: "task" } }),
    validator: limited,
    kind: "undeclared-action",
    nodeId: "root",
    pointer: "/root/events/onPress/name",
    expected: ["manifest: none"],
  },
  {
    rule: "intent",
    name: "args outside capability schema (law 4)",
    source: "docs/spec.md:443,488",
    input: event({ type: "action", name: "tasks.claim", args: { id: 1 } }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/args/id",
    expected: ["string", "128"],
  },
  {
    rule: "intent",
    name: "missing action arg",
    source: "docs/spec.md:443,488",
    input: event({ type: "action", name: "tasks.claim", args: {} }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/args/id",
    expected: ['"id"', "required"],
  },
  {
    rule: "intent",
    name: "extra action arg",
    source: "docs/spec.md:443,488",
    input: event({ type: "action", name: "tasks.claim", args: { id: "task", extra: true } }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/args/extra",
    expected: ["one of: id"],
  },
  {
    rule: "intent",
    name: "bind argument exists",
    source: "docs/spec.md:442,470,488",
    input: event({ ...action, bind: "missing" }, "textField", "onCommit"),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onCommit/bind",
    expected: ["one of: id, reason", "string"],
  },
  {
    rule: "intent",
    name: "bind matches carries",
    source: "docs/spec.md:442,470,488",
    input: event(action, "checkbox", "onChange"),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onChange/bind",
    expected: ["boolean", "no compatible arguments", "omit bind"],
  },
  {
    rule: "intent",
    name: "bind needs carrying event",
    source: "docs/spec.md:442,470,488",
    input: event(action),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/bind",
    expected: ["omit bind", "carries none"],
  },
  {
    rule: "intent",
    name: "bound arg omitted from args",
    source: "docs/spec.md:442,470,488",
    input: event({ ...action, args: { id: "task", reason: "why" } }, "textField", "onCommit"),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onCommit/args/reason",
    expected: ["bound argument omitted"],
  },
  {
    rule: "intent",
    name: "unbound required args remain required",
    source: "docs/spec.md:442,470,488",
    input: event({ ...action, args: {} }, "textField", "onCommit"),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onCommit/args/id",
    expected: ['"id"', "required"],
  },
  {
    rule: "intent",
    name: "intent fields closed",
    source: "docs/spec.md:469,488",
    input: event({ type: "setState", key: "filter", value: "all", script: "run" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/script",
    expected: ["fields: type, key, value"],
  },
  {
    rule: "keys",
    name: "keys chord outside the grammar",
    source: "docs/spec.md:1582",
    input: tree(
      node(
        "button",
        { label: "Test" },
        {
          events: { onPress: { type: "setState", key: "filter", value: "all" } },
          keys: { "shift+mod+s": { event: "onPress" } },
        },
      ),
    ),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/keys/shift+mod+s",
    expected: ["modifiers in that order"],
  },
  {
    rule: "keys",
    name: "keys event not offered",
    source: "docs/spec.md:1582",
    input: tree(node("button", { label: "Test" }, { keys: { "mod+s": { event: "onPress" } } })),
    kind: "undeclared-event",
    nodeId: "root",
    pointer: "/root/keys/mod+s/event",
    expected: ["an event this node offers"],
  },
  {
    rule: "keys",
    name: "keys surface chord on two always-rendered nodes",
    source: "docs/spec.md:1582",
    input: tree(
      node(
        "stack",
        {},
        {
          children: ["root/a", "root/b"].map((id) => ({
            id,
            kind: "button",
            props: { label: "Test" },
            events: { onPress: { type: "setState", key: "filter", value: "all" } },
            keys: { [id === "root/a" ? "mod+s" : "ctrl+s"]: { event: "onPress" } },
          })),
        },
      ),
    ),
    kind: "invalid-prop",
    nodeId: "root/b",
    pointer: "/root/children/1/keys/ctrl+s",
    expected: ["no other always-rendered node holds"],
  },
  {
    rule: "drag",
    name: "drag on a kind that is not draggable",
    source: "docs/spec.md:1590",
    input: tree(node("text", { text: "Row" }, { drag: { type: "row", value: "a" } })),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/drag",
    expected: ["is not draggable"],
  },
  {
    rule: "drag",
    name: "drop naming an event without the drop role",
    source: "docs/spec.md:1590",
    input: tree(
      node(
        "button",
        { label: "Test" },
        {
          events: { onPress: { type: "setState", key: "filter", value: "all" } },
          drop: { event: "onPress", accepts: ["row"] },
        },
      ),
    ),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/drop/event",
    expected: ["a drop event this node offers"],
  },
  {
    rule: "drag",
    name: "drag value a drop cannot carry",
    source: "docs/spec.md:1590",
    input: tree(
      node(
        "stack",
        {},
        {
          children: [
            { id: "root/a", kind: "text", props: { text: "Row" }, drag: { type: "row", value: "a" } },
            {
              id: "root/b",
              kind: "box",
              props: {},
              events: { onDrop: { type: "setState", key: "filter", value: "all" } },
              drop: { event: "onDrop", accepts: ["row"] },
            },
          ],
        },
      ),
    ),
    kind: "invalid-prop",
    nodeId: "root/a",
    pointer: "/root/children/0/drag/value",
    expected: ["a payload its drop event can carry (integer)"],
    validator: dragging,
  },
  {
    rule: "focus",
    name: "focus on a missing node",
    source: "docs/spec.md:1369",
    input: { ...tree(node("stack", {}, { children: [child()] })), focus: "root/other" },
    kind: "not-found",
    nodeId: "root",
    pointer: "/focus",
    expected: ["node in this tree for focus root/other"],
  },
  {
    rule: "focus",
    name: "focus under a when",
    source: "docs/spec.md:1369",
    input: {
      ...tree(node("stack", {}, { when: false, children: [child()] })),
      focus: "root/child",
    },
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/focus",
    expected: ["always rendered"],
  },
  {
    rule: "focus",
    name: "focus not a node id",
    source: "docs/spec.md:1369",
    input: { ...tree(), focus: "child" },
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/focus",
    expected: ["node id for focus"],
  },
  {
    rule: "id",
    name: "duplicate id",
    source: "docs/spec.md:489",
    input: tree(node("stack", {}, { children: [child(), child()] })),
    kind: "duplicate-key",
    nodeId: "root/child",
    pointer: "/root/children/1/id",
    expected: ["unique key-path id"],
  },
  {
    rule: "id",
    name: "root id",
    source: "docs/spec.md:489",
    input: tree(node("stack", {}, { id: "other" })),
    kind: "invalid-prop",
    nodeId: "other",
    pointer: "/root/id",
    expected: ["root as the root id"],
  },
  {
    rule: "id",
    name: "child id outside parent",
    source: "docs/spec.md:489",
    input: tree(node("stack", {}, { children: [child("other/child")] })),
    kind: "invalid-prop",
    nodeId: "other/child",
    pointer: "/root/children/0/id",
    expected: ["key path under root"],
  },
  {
    rule: "id",
    name: "empty key segment",
    source: "docs/spec.md:489",
    input: tree(node("stack", {}, { children: [child("root//child")] })),
    kind: "invalid-prop",
    nodeId: "root//child",
    pointer: "/root/children/0/id",
    expected: ["encoded key path under root"],
  },
  {
    rule: "expressions",
    name: "when reads a root the tree does not offer",
    source: "docs/spec.md:1300",
    input: tree(node("text", { text: "Row" }, { when: { $path: "data.rows" } })),
    kind: "unknown-name",
    nodeId: "root",
    pointer: "/root/when/$path",
    expected: ["one of:", "local", "self"],
  },
  {
    rule: "slot",
    name: "two slot nodes with one name",
    source: "docs/spec.md:1607",
    input: tree(node("stack", {}, { children: [region("root/a", "main"), region("root/b", "main")] })),
    kind: "invalid-prop",
    nodeId: "root/b",
    pointer: "/root/children/1/props/name",
    expected: ["a slot name used once in the tree"],
    validator: slotted,
  },
  {
    rule: "slot",
    name: "33 slot nodes",
    source: "docs/spec.md:1607",
    input: tree(
      node("stack", {}, { children: Array.from({ length: 33 }, (_, index) => region(`root/s${index}`, `s${index}`)) }),
    ),
    kind: "limit-exceeded",
    nodeId: "root/s32",
    pointer: "/root/children/32",
    expected: ["at most 32 slot nodes"],
    validator: slotted,
  },
  {
    rule: "limits",
    name: "node count",
    source: "docs/spec.md:490",
    input: tree(node("stack", {}, { children: [child()] })),
    options: { limits: { nodes: 1 } },
    kind: "limit-exceeded",
    nodeId: "root",
    pointer: "/root/children/0",
    expected: ["at most 1 nodes"],
  },
  {
    rule: "limits",
    name: "depth",
    source: "docs/spec.md:490",
    input: tree(node("stack", {}, { children: [child()] })),
    options: { limits: { depth: 1 } },
    kind: "limit-exceeded",
    nodeId: "root",
    pointer: "/root/children/0",
    expected: ["at most 1 node levels", "root is level 1"],
  },
  {
    rule: "limits",
    name: "UTF-8 JSON bytes",
    source: "docs/spec.md:490",
    input: tree(),
    options: { limits: { bytes: 1 } },
    kind: "limit-exceeded",
    nodeId: "root",
    pointer: "",
    expected: ["at most 1 UTF-8 JSON bytes"],
  },
  {
    rule: "navigate",
    name: "navigate from a widget that does not opt in",
    source: "docs/spec.md:1493",
    input: event({ type: "navigate", to: "/tasks/1" }),
    kind: "invalid-prop",
    nodeId: "root",
    pointer: "/root/events/onPress/type",
    expected: ["no navigate"],
  },
];

function errors(row: Row): readonly LiveframeError[] {
  const result = (row.validator ?? validator).validateTree(row.input, row.options);
  expect(result.ok, row.name).toBe(false);
  if (result.ok) throw new Error(`Accepted invalid row: ${row.name}`);
  return result.errors;
}

describe("min and max height", () => {
  test("min_max_height_validate_and_project", () => {
    const scroll = (style: Record<string, unknown>) =>
      validator.validateTree(tree(node("scroll", { label: "List" }, { style })));
    expect(scroll({ minHeight: "size.rail", maxHeight: { base: "50%", "bp.sm": "24ch" } }).ok).toBe(true);
    for (const style of [{ maxHeight: "13px" }, { minHeight: "101%" }, { maxHeight: { "bp.sm": "fill" } }]) {
      expect(scroll(style).ok, JSON.stringify(style)).toBe(false);
    }
  });

  test("max_height_rejects_undeclared", () => {
    const result = validator.validateTree(tree(node("button", { label: "Test" }, { style: { maxHeight: "fill" } })));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatchObject({ kind: "invalid-prop", pointer: "/root/style/maxHeight" });
  });
});

describe("shared structure pieces", () => {
  test("structure_pieces_match_tree_walk", async () => {
    // Captured from `validateTree` before the walk's rules moved into `validate/structure.ts` (2026-10-22),
    // over every failing-case row and every proof tree. Any drift in a rule, its text or its order fails here.
    // Dimension expected text reflects the approved 0.3.0 fraction rejection.
    const baseline: { name: string; errors: readonly LiveframeError[] }[] = await Bun.file(
      new URL("./fixtures/validator-baseline.json", import.meta.url),
    ).json();
    const actual: { name: string; errors: readonly LiveframeError[] }[] = [];
    for (const row of rows) {
      const result = (row.validator ?? validator).validateTree(row.input, row.options);
      actual.push({ name: row.name, errors: result.ok ? [] : result.errors });
    }
    for (const name of [
      "agent-home",
      "core-queue.small",
      "core-queue.medium",
      "core-queue.large",
      "core-queue.full",
      "git-status",
      "rack-module",
    ]) {
      const input = await Bun.file(new URL(`./fixtures/proof/${name}.tree.json`, import.meta.url)).json();
      const result = validator.validateTree(input);
      actual.push({ name: `proof:${name}`, errors: result.ok ? [] : result.errors });
    }
    expect(actual).toEqual(baseline);
  });
});

describe("spec §10 failing-case matrix", () => {
  test("every_spec_rule_has_a_row", async () => {
    const spec = await Bun.file(new URL("../../docs/spec.md", import.meta.url)).text();
    const section = spec.split("## 10. Validation\n")[1]?.split("## 11.")[0];
    expect(section).toBeDefined();
    const bullets = [...(section ?? "").matchAll(/^- (.+)$/gm)].map((match) => match[1]);
    expect(bullets).toEqual(Object.values(rules));
    expect(Object.keys(rules).sort()).toEqual([...new Set(rows.map((row) => row.rule))].sort());
    expect(new Set(rows.map((row) => row.name)).size).toBe(rows.length);
    for (const row of rows) expect(row.source).toMatch(/^docs\/spec\.md:\d+(,\d+)*$/);
  });

  test("each_row_fails_as_specified", () => {
    for (const row of rows) {
      expect(errors(row), `${row.name} (${row.source})`).toContainEqual(
        expect.objectContaining({ kind: row.kind, nodeId: row.nodeId, pointer: row.pointer }),
      );
    }
  });

  test("expected_text_is_actionable", () => {
    for (const row of rows) {
      const found = errors(row);
      for (const error of found) {
        expect(error.expected?.trim(), row.name).toBeTruthy();
        expect(error.expected, row.name).not.toMatch(
          /^(?:valid|invalid|a required property|a string|an array|an object|a value|a schema|something)(?: input| value)?$/i,
        );
        expect(error.nodeId, row.name).toBeTruthy();
        expect(error.pointer, row.name).toMatch(/^(?:\/(?:[^~]|~[01])*)*$/);
      }
      const target = found.find(
        (error) => error.kind === row.kind && error.nodeId === row.nodeId && error.pointer === row.pointer,
      );
      for (const text of row.expected) expect(target?.expected, row.name).toContain(text);
    }
  });
});

describe("urlHosts", () => {
  const capabilities = JSON.parse(readFileSync("conformance/corpus/common/capabilities.json", "utf8"));
  const manifest = JSON.parse(readFileSync("conformance/corpus/common/manifest.json", "utf8"));
  const catalog = JSON.parse(readFileSync("conformance/corpus/common/url-catalog.json", "utf8"));
  const hostsCatalog = JSON.parse(readFileSync("conformance/corpus/common/url-hosts-catalog.json", "utf8"));
  const link = (href: string) => ({
    format: "liveframe/1",
    catalogId: "proof.ui@1",
    surfaceId: "s",
    revision: 1,
    root: { id: "root", kind: "link", props: { label: "Go", href } },
  });
  const verdicts = (validator: ReturnType<typeof compileValidator>, hrefs: readonly string[]) =>
    hrefs.map((href) => validator.validateTree(link(href)).ok);

  test("url_hosts_option_rejects_an_off_list_host_the_catalog_allows", () => {
    const validator = compileValidator({ catalog, capabilities, manifest, urlHosts: ["assets.tenant-a.example"] });
    expect(verdicts(validator, ["https://assets.tenant-a.example/x", "https://evil.example/x", "/relative"])).toEqual([
      true,
      false,
      true,
    ]);
    const result = validator.validateTree(link("https://evil.example/x"));
    expect(result.ok ? [] : result.errors).toEqual([
      expect.objectContaining({ kind: "invalid-prop", pointer: "/root/props/href" }),
    ]);
    // The catalog alone allows it.
    expect(compileValidator({ catalog, capabilities, manifest }).validateTree(link("https://evil.example/x")).ok).toBe(
      true,
    );
  });

  test("url_hosts_option_never_widens_a_catalog_rule", () => {
    // The catalog lists example.com and *.cdn.example.com; the deployment lists example.com and other.example.
    const validator = compileValidator({
      catalog: hostsCatalog,
      capabilities,
      manifest,
      urlHosts: ["example.com", "other.example"],
    });
    expect(
      verdicts(validator, ["https://example.com/", "https://other.example/", "https://img.cdn.example.com/x.png"]),
    ).toEqual([true, false, false]);
  });

  test("two_url_hosts_lists_do_not_share_a_cached_validator", () => {
    const a = compileValidator({ catalog, capabilities, manifest, urlHosts: ["a.example"] });
    const b = compileValidator({ catalog, capabilities, manifest, urlHosts: ["b.example"] });
    const open = compileValidator({ catalog, capabilities, manifest });
    const hrefs = ["https://a.example/", "https://b.example/"];
    expect(verdicts(a, hrefs)).toEqual([true, false]);
    expect(verdicts(b, hrefs)).toEqual([false, true]);
    expect(verdicts(open, hrefs)).toEqual([true, true]);
    // A repeat with an equal list is a hit and keeps its verdicts.
    expect(verdicts(compileValidator({ catalog, capabilities, manifest, urlHosts: ["a.example"] }), hrefs)).toEqual([
      true,
      false,
    ]);
  });

  test("empty_url_hosts_blocks_every_absolute_url", () => {
    const validator = compileValidator({ catalog, capabilities, manifest, urlHosts: [] });
    expect(verdicts(validator, ["https://example.com/", "HTTPS://x.example", "/relative", "x.png"])).toEqual([
      false,
      false,
      true,
      true,
    ]);
    const result = validator.validateTree(link("https://example.com/"));
    expect(result.ok ? [] : result.errors.map((error) => error.expected)).toEqual([
      "no absolute URL: this deployment allows no host",
    ]);
  });

  test("url_hosts_option_is_checked_at_compile", () => {
    for (const [urlHosts, pointer] of [
      ["cdn.example.com", "/urlHosts"],
      [["Cdn.example.com"], "/urlHosts/0"],
      [["ok.example", "https://x.example"], "/urlHosts/1"],
      [["a.*.example"], "/urlHosts/0"],
      [Array.from({ length: 65 }, (_, i) => `h${i}.example`), "/urlHosts"],
    ] as const) {
      let errors: readonly LiveframeError[] = [];
      try {
        compileValidator({ catalog, capabilities, manifest, urlHosts: urlHosts as never });
      } catch (error) {
        errors = (error as { errors: readonly LiveframeError[] }).errors;
      }
      expect(errors).toEqual([expect.objectContaining({ kind: "invalid-document", pointer })]);
    }
  });
});

describe("node ids (plan 057 Task 9)", () => {
  test("is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids", () => {
    for (const id of seededIds(9057, 20_000)) {
      const expected = keyPathGrammar.test(id);
      expect(isKeyPath(id, 0), JSON.stringify(id)).toBe(expected);
      // From an offset, as the walk tests the part of an id under its parent.
      expect(isKeyPath(`root/${id}`, 5), JSON.stringify(id)).toBe(expected);
    }
  });

  test("validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees", async () => {
    // Captured from `validateTree` at f0112ec, before the id check stopped building `${parentId}/` and testing a
    // regular expression. Any change in what is rejected, or in an error's kind, pointer, node or text, fails here.
    const baseline: string[][] = await Bun.file(new URL("./fixtures/broken-ids-baseline.json", import.meta.url)).json();
    const { focus: _, ...base } = proof as Record<string, unknown>;
    const actual = seededBrokenTrees(57, 200, base).map((input) => {
      const result = validator.validateTree(input);
      return result.ok ? [] : result.errors.map((e) => `${e.kind} ${e.pointer} ${e.nodeId} | ${e.message}`);
    });
    expect(actual).toEqual(baseline);
  });
});
