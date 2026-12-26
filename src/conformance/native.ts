// Conformance for a renderer without a browser (spec §13). It drives only the app's callbacks, with JSON in and JSON
// out, so the client may be another process in any language.
import { winningStates } from "../design.ts";
import { axisNames, axisOverlays, joinVariant, nodeAxisValues } from "../formats/axes.ts";
import { sameJson } from "../formats/json.ts";
import { combineStates, resolveStructure, type StructureEntry } from "../formats/structure.ts";
import { cancelling, cascadeStates } from "../formats/vocabulary.ts";
import {
  arr,
  bool,
  type Catalog,
  type CompileValidatorOptions,
  checkOffered,
  compileValidator,
  type Definition,
  type Infer,
  type Intent,
  type IntentOrigin,
  type semantics as librarySemantics,
  num,
  obj,
  str,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "../index.ts";
import { checkValue } from "../schema.ts";
import { actionFacts } from "../validate/compile.ts";
import { type ConformanceCase, ConformanceFailure, check } from "./case.ts";
import { intentsOf, nodesOf, pixels, rigid, unknownKind } from "./shared.ts";

const size = { width: num({ minimum: 0 }), height: num({ minimum: 0 }) };
const token = str({ maxLength: 64 });
const drawnPart = obj(
  {
    slot: token,
    /** The catalog's states the part itself is in, by name; never `rest`. */
    states: arr(token, { maxItems: 64 }),
    /** How it is placed: in the flow, over its holder, pinned to a scroller, or over the whole window (`cover`). */
    place: str({ maxLength: 6, enum: ["flow", "over", "pinned", "cover"] }),
    /** Its font size, which an `em` counts in. */
    em: num({ minimum: 1 }),
    /** Whether this part, or something that holds it, is hidden. */
    hidden: bool(),
    /** Its measured border box in the window; null when it is hidden. */
    box: obj({ x: num(), y: num(), ...size }, {}, { nullable: true }),
  },
  /** Its padding and borders on each axis, when they are wider than the size the table gives. */
  { floor: obj(size) },
);
const drawnSurface = obj({
  /** Whether the app's whole-surface fallback is on the screen. */
  fallback: bool(),
  /** The node that holds the keyboard focus. */
  focus: str({ maxLength: 4096, nullable: true }),
  window: obj(size),
  /** What `1rem` is, in the unit of every box. */
  rem: num({ minimum: 1 }),
  /** Every drawn node, in tree order. */
  nodes: arr(
    obj({
      id: str({ maxLength: 4096 }),
      /** What the platform's accessibility tree holds for this node itself, not for its children. */
      accessible: arr(obj({ role: str({ maxLength: 32 }), name: str({ maxLength: 10000 }) }), { maxItems: 256 }),
      /** Every part it draws, one of them its `root`. */
      parts: arr(drawnPart, { maxItems: 4096 }),
    }),
    { maxItems: 5000 },
  ),
});
/** What is on the screen, measured by the client. */
export type DrawnSurface = Infer<typeof drawnSurface>;
type DrawnNode = DrawnSurface["nodes"][number];
type DrawnPart = DrawnNode["parts"][number];
type Box = NonNullable<DrawnPart["box"]>;

/** What a user does to one drawn part: a node, a slot (default `root`) and which of its parts there (default 0). */
export type NativeOperation = {
  readonly node: string;
  readonly slot?: string;
  readonly index?: number;
} & (
  | { readonly do: "press" }
  | { readonly do: "focus" }
  /** One edit that replaces what the part holds. */
  | { readonly do: "type"; readonly text: string }
);

/** The client under test. A promise settles once what it did is on the screen. */
export type NativeRendererDriver = {
  /** Starts a new surface that shows nothing and has sent nothing. `confirm` is the user's answer to each confirmation. */
  open(setup: {
    readonly catalog: unknown;
    readonly capabilities: unknown;
    readonly manifest: unknown;
    readonly confirm: boolean;
  }): Promise<void>;
  /** Hands the client an arrival, as its host would. It may be invalid. */
  show(tree: unknown): Promise<void>;
  /** What is on the screen now. A missing or unknown field fails the case. */
  report(): Promise<DrawnSurface>;
  /** Acts through the client's own input path, never by raising an event. */
  operate(operation: NativeOperation): Promise<void>;
  /** Everything handed to the host since `open`, in order. */
  intents(): Promise<readonly { readonly intent: Intent; readonly origin: IntentOrigin }[]>;
};

type Steps = readonly NativeOperation[];
type NativeInteraction = { readonly tree: UiTree; readonly steps: Steps; readonly intents: readonly Intent[] };
type NativeExample = {
  readonly tree: UiTree;
  readonly steps?: Steps;
  /**
   * Nodes with no child on the screen after `steps`: a closed menu, a tab that is not selected. The client still
   * reports each one, with a hidden root when nothing of it shows.
   */
  readonly closed?: readonly string[];
};
export type NativeRendererSuiteOptions = CompileValidatorOptions & {
  readonly driver: NativeRendererDriver;
  readonly fixtures: {
    /** Together they draw every kind of the catalog, every part it describes, and each state it describes one in. */
    readonly examples: readonly NativeExample[];
    /** States that no step can bring about, such as one that holds during a drag. Their entries are not judged. */
    readonly unreachable?: readonly string[];
    readonly interactions: readonly NativeInteraction[];
    /** `gated` has a `when` that is false at first; `show` and `hide` raise the `setLocal` events that turn it. */
    readonly local: { readonly tree: UiTree; readonly show: Steps; readonly hide: Steps; readonly gated: string };
    /** Raises an action the capabilities mark `confirm: true`. Needed when they declare one. */
    readonly confirmation?: NativeInteraction;
    /**
     * `steps` draw `gated` by a `setLocal` event and leave the focus on `focus`; `next` is a later revision that adds
     * a node.
     */
    readonly survival: {
      readonly tree: UiTree;
      readonly next: UiTree;
      readonly steps: Steps;
      readonly focus: string;
      readonly gated: string;
    };
    /** `next` is a later revision of `tree` with another `focus`; `away` then leaves the focus on another node. */
    readonly focus: { readonly tree: UiTree; readonly next: UiTree; readonly away: Steps };
    /** The role the client gives each library `semantics` value the examples use; the catalog states none. */
    readonly semantics?: Readonly<Partial<Record<(typeof librarySemantics)[number], string>>>;
  };
};

const CASE_TIMEOUT_MS = 30_000;
/** Layout rounds to device pixels. */
const TOLERANCE = 0.51;
const text = (value: unknown) => JSON.stringify(value);
const where = ({ node, slot = "root", index = 0 }: NativeOperation) => `${node}.${slot}${index ? `[${index}]` : ""}`;
const isRecord = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);
/** Whether a node is on the screen. */
const drawn = (surface: DrawnSurface, id: string) => surface.nodes.some((node) => node.id === id);

/**
 * The cases for a client that draws without a browser. Reports are trusted: the suite judges what the client says it
 * drew, not whether it measured it.
 */
export function nativeRendererSuite(options: NativeRendererSuiteOptions): ConformanceCase[] {
  const { driver, fixtures } = options;
  const installed = validateCatalog(options.catalog);
  // Surface ids no client has seen, so an answer kept from another run is refused.
  const run = Math.random().toString(36).slice(2, 10);
  let opened = 0;
  /** Where each intent id was first seen. */
  const claimed = new Map<unknown, string>();
  function catalogOf(rule: string): Catalog {
    check(installed.ok, rule, "§5", installed.ok ? [] : installed.errors);
    return installed.value;
  }

  /** One surface of one case. */
  async function start(rule: string, confirm = true) {
    const surfaceId = `lfnative-${run}-${++opened}`;
    const validator = compileValidator(options);
    let current: UiTree | undefined;
    const { catalog, capabilities, manifest } = options;
    await driver.open({ catalog, capabilities, manifest, confirm });

    async function report(): Promise<DrawnSurface> {
      const checked = checkValue(drawnSurface, await driver.report());
      check(
        checked.ok,
        rule,
        "§13",
        checked.ok ? [] : checked.errors.map((error) => `report${error.pointer}: ${error.message}`),
      );
      const seen = checked.value;
      check(!seen.fallback || !seen.nodes.length, rule, "§11", ["The fallback and nodes of a tree are both shown"]);
      const order = current ? inTreeOrder(current.root) : [];
      let last = -1;
      for (const { id, parts } of seen.nodes) {
        const at = order.indexOf(id);
        check(at >= 0, rule, "§11", [`${id}: drawn, and not a node of the accepted tree`]);
        check(at > last, rule, "§11", [`${id}: drawn twice or out of tree order`]);
        last = at;
        const roots = parts.filter((part) => part.slot === "root").length;
        check(roots === 1, rule, "§11", [`${id}: reported with ${roots} root parts; every drawn node has one`]);
      }
      return seen;
    }
    return {
      report,
      /** Shows a tree that is valid. */
      async show(tree: UiTree) {
        const own = { ...tree, surfaceId };
        const checked = validator.validateTree(own);
        check(checked.ok, rule, "§13", checked.ok ? [] : checked.errors);
        if (!current || own.revision > current.revision) current = own;
        await driver.show(own);
        return report();
      },
      /** Shows a tree that is not. */
      async refuse(tree: UiTree) {
        const own = { ...tree, surfaceId };
        check(!validator.validateTree(own).ok, rule, "§13", ["The suite expected this arrival to be invalid"]);
        await driver.show(own);
        return report();
      },
      /** Operates parts that are on the screen: a user cannot reach another. */
      async operate(steps: Steps) {
        for (const step of steps) {
          const node = (await report()).nodes.find(({ id }) => id === step.node);
          const part = node?.parts.filter(({ slot }) => slot === (step.slot ?? "root"))[step.index ?? 0];
          check(part?.box && !part.hidden, rule, "§11", [
            `${where(step)}: not on the screen, so no user can ${step.do}`,
          ]);
          await driver.operate(step);
        }
        return report();
      },
      /** What reached the host, each checked as a host checks it. */
      async sent() {
        const sent = await received(rule);
        for (const [i, { intent, origin }] of sent.entries()) {
          // A host that claims intents once refuses one without an id (spec §7.7).
          check(origin.intentId !== undefined, rule, "§11", [`${text(origin)} carries no intentId`]);
          const at = `${surfaceId} ${i}`;
          check((claimed.get(origin.intentId) ?? at) === at, rule, "§11", [
            `${text(origin)}: another intent had this intentId, so a host drops this one`,
          ]);
          claimed.set(origin.intentId, at);
          const offered = checkOffered(current as UiTree, origin, intent, validator);
          check(offered.ok, rule, "§8", [
            `${text(origin)} sent ${text(intent)}`,
            ...(offered.ok ? [] : offered.errors.map((error) => `${error.pointer}: ${error.message}`)),
          ]);
        }
        return sent;
      },
    };
  }
  async function received(rule: string) {
    const sent = await driver.intents();
    check(
      Array.isArray(sent) && sent.every((each) => isRecord(each) && isRecord(each.intent) && isRecord(each.origin)),
      rule,
      "§13",
      ["`intents` must answer a list of { intent, origin }"],
    );
    return sent;
  }
  async function interact(rule: string, { tree, steps, intents }: NativeInteraction) {
    check(steps.length && intents.length, rule, "§13", ["An interaction needs steps and the intents they raise"]);
    const surface = await start(rule);
    await surface.show(tree);
    await surface.operate(steps);
    const sent = await surface.sent();
    const actual = sent.map(({ intent }) => intent);
    check(sameJson(actual, intents), rule, "§8", [
      `${steps.map(where).join(", ")}: expected ${text(intents)}; received ${text(actual)}`,
    ]);
    return sent;
  }
  function gate(rule: string, tree: UiTree, id: string) {
    const gated = nodesOf(tree).some((node) => node.id === id && node.when !== undefined);
    check(gated, rule, "§13", [`${id} must have a \`when\``]);
    const local = intentsOf(tree).some((intent) => intent.type === "setLocal");
    check(local, rule, "§13", ["The tree must carry a `setLocal` event"]);
  }

  /** Shows each example after its steps, with the nodes that must be on the screen; answers the kinds seen open. */
  async function eachExample(
    rule: string,
    visit: (surface: DrawnSurface, example: NativeExample, nodes: readonly UiNode[]) => void,
  ): Promise<ReadonlySet<string>> {
    const kinds = new Set<string>();
    for (const example of fixtures.examples) {
      const surface = await start(rule);
      await surface.show(example.tree);
      const seen = await surface.operate(example.steps ?? []);
      const nodes = [example.tree.root];
      for (const node of nodes) {
        if (example.closed?.includes(node.id)) continue;
        kinds.add(node.kind);
        nodes.push(...(node.children ?? []).filter((child) => child.when === undefined || drawn(seen, child.id)));
      }
      visit(seen, example, nodes);
    }
    return kinds;
  }

  const cases: Record<string, (rule: string) => Promise<void>> = {
    async invalid_arrival_shows_only_the_fallback_and_recovers(rule) {
      const { tree } = fixtures.survival;
      const [child, ...others] = tree.root.children ?? [];
      const undeclared = { conformanceUndeclaredEvent: { type: "setState", key: "undeclared", value: null } } as const;
      // The rest of each tree is valid, so a client that draws what it can shows more than the fallback.
      const spoil = (node: UiNode): UiNode[] => [
        { ...node, kind: unknownKind(catalogOf(rule).definitions) },
        { ...node, events: { ...node.events, ...undeclared } },
      ];
      const roots = child
        ? spoil(child).map((bad) => ({ ...tree.root, children: [bad, ...others] }))
        : spoil(tree.root);
      for (const root of roots) {
        const surface = await start(rule);
        for (const earlier of [false, true]) {
          if (earlier) check(drawn(await surface.show(tree), "root"), rule, "§11", ["A valid tree drew nothing"]);
          const seen = await surface.refuse({ ...tree, revision: tree.revision + 1, root });
          check(seen.fallback && !seen.nodes.length, rule, "§11", [
            `An invalid arrival must show only the fallback: fallback ${seen.fallback}, drawn ${seen.nodes.map(({ id }) => id).join(", ") || "nothing"}`,
          ]);
        }
        const again = await surface.show({ ...tree, revision: tree.revision + 2 });
        check(!again.fallback && drawn(again, "root"), rule, "§11", ["The next valid arrival did not recover"]);
        check(!(await surface.sent()).length, rule, "§8", ["An invalid arrival raised an intent"]);
      }
    },
    async interactions_raise_one_complete_intent(rule) {
      check(fixtures.interactions.length, rule, "§13", ["Missing interactions fixture"]);
      for (const fixture of fixtures.interactions) await interact(rule, fixture);
    },
    async when_false_node_is_not_drawn(rule) {
      const { tree, show, hide, gated } = fixtures.local;
      gate(rule, tree, gated);
      const surface = await start(rule);
      const seen = [await surface.show(tree), await surface.operate(show), await surface.operate(hide)];
      check(
        seen.every((each) => drawn(each, "root")),
        rule,
        "§11",
        ["The surface drew nothing"],
      );
      const states = seen.map((each) => drawn(each, gated)).join(", ");
      check(states === "false, true, false", rule, "§8", [
        `${gated} must be drawn only while its \`when\` is true; at first, after show and after hide: ${states}`,
      ]);
    },
    async set_local_redraws_and_never_reaches_the_host(rule) {
      const { tree, show, gated } = fixtures.local;
      gate(rule, tree, gated);
      const surface = await start(rule);
      const before = await surface.show(tree);
      const after = await surface.operate(show);
      check(!drawn(before, gated) && drawn(after, gated), rule, "§8", ["`setLocal` did not change what is drawn"]);
      const sent = await received(rule);
      check(!sent.length, rule, "§8", [`\`setLocal\` reached the host: ${text(sent)}`]);
    },
    async confirm_required_action_without_a_yes_sends_nothing(rule) {
      const fixture = fixtures.confirmation;
      check(fixture, rule, "§13", [`Missing confirmation fixture for ${confirmed.join(", ")}`]);
      const gated = fixture.intents.every((intent) => intent.type === "action" && confirmed.includes(intent.name));
      check(gated, rule, "§13", ["The confirmation fixture must raise only actions marked `confirm: true`"]);
      // With a yes first: steps that raise nothing would prove nothing.
      const sent = await interact(rule, fixture);
      const approved = sent.every(({ origin }) => origin.confirmed === true);
      check(approved, rule, "§8", ["An approved intent must carry `confirmed: true`"]);
      const surface = await start(rule, false);
      await surface.show(fixture.tree);
      await surface.operate(fixture.steps);
      const refused = await received(rule);
      check(!refused.length, rule, "§11", [`Reached the host without a yes: ${text(refused)}`]);
    },
    async focus_and_local_state_survive_a_revision(rule) {
      const { tree, next, steps, focus, gated } = fixtures.survival;
      gate(rule, tree, gated);
      const had = new Set(nodesOf(tree).map((node) => node.id));
      const added = nodesOf(next).find((node) => !had.has(node.id) && node.when === undefined);
      check(next.revision > tree.revision && added, rule, "§13", [
        "`next` must be a later revision that adds a node without a `when`",
      ]);
      const surface = await start(rule);
      check(!drawn(await surface.show(tree), gated), rule, "§13", [`${gated} must start hidden`]);
      const held = (seen: DrawnSurface, when: string) => {
        check(seen.focus === focus, rule, "§11", [`${when}: the focus is on ${seen.focus ?? "nothing"}, not ${focus}`]);
        check(drawn(seen, gated), rule, "§8", [`${when}: local state was lost, ${gated} is not drawn`]);
      };
      held(await surface.operate(steps), "Before the revision");
      const later = await surface.show(next);
      check(drawn(later, added.id), rule, "§11", [`The later revision was not drawn: ${added.id} is missing`]);
      held(later, "After the revision");
      const stale = await surface.show(tree);
      check(drawn(stale, added.id), rule, "§11", ["A lower revision replaced the accepted one"]);
      held(stale, "After a stale revision");
    },
    async focus_mark_moves_focus_once(rule) {
      const { tree, next, away } = fixtures.focus;
      const mark = next.focus;
      check(next.revision > tree.revision && mark !== undefined && mark !== tree.focus, rule, "§13", [
        "The focus fixture's `next` must be a later revision of `tree` with a different `focus`",
      ]);
      const surface = await start(rule);
      const before = (await surface.show(tree)).focus;
      check(before !== mark, rule, "§13", [`${mark} must not hold the focus before the mark moves it`]);
      const moved = (await surface.show(next)).focus;
      check(moved === mark, rule, "§11", [`A changed focus mark must move the focus to ${mark}; it is on ${moved}`]);
      const left = (await surface.operate(away)).focus;
      check(left !== mark, rule, "§13", [`\`away\` must leave the focus on another node than ${mark}`]);
      const kept = (await surface.show({ ...next, revision: next.revision + 1 })).focus;
      check(kept === left, rule, "§11", [`The same mark moved the focus again, from ${left} to ${kept}`]);
    },
    async every_node_has_its_declared_role_and_name(rule) {
      const catalog = catalogOf(rule);
      const wrong = new Set<string>();
      const kinds = await eachExample(rule, (surface, { closed = [] }, nodes) => {
        const seen = new Map(surface.nodes.map((node) => [node.id, node]));
        const visible = (id: string) => rootOf(seen.get(id))?.hidden === false;
        const shows = (id: string) =>
          seen.get(id)?.accessible.length || seen.get(id)?.parts.some((part) => !part.hidden);
        const say = ({ id, kind }: UiNode, problem: string | undefined) =>
          problem && wrong.add(`${id} (${kind}): ${problem}`);
        for (const node of nodes) {
          const found = seen.get(node.id);
          if (closed.includes(node.id)) {
            const inside = inTreeOrder(node).slice(1).filter(shows);
            say(node, found ? inside.map((id) => `closed, and ${id} is on the screen`).join("; ") : "not drawn");
          } else if (!found || !visible(node.id)) say(node, "not drawn");
          else say(node, accessibleDifference(catalog, node, found, fixtures.semantics));
        }
      });
      for (const { kind, slot } of catalog.definitions)
        if (!slot && !kinds.has(kind)) wrong.add(`${kind}: no example draws one that is not closed`);
      check(!wrong.size, rule, "§5", [...wrong]);
    },
    async parts_are_built_as_the_catalog_says(rule) {
      const catalog = catalogOf(rule);
      const wrong = new Set<string>();
      const met = new Set<string>();
      await eachExample(rule, (surface, { tree }) => {
        for (const problem of structureDifferences(catalog, tree, surface, met)) wrong.add(problem);
      });
      // Where the pointer rests and which place a node has are not the fixture's to say.
      const live = ["hover", "active", "alternate", ...(fixtures.unreachable ?? [])];
      for (const key of Object.keys(catalog.structure ?? {}))
        if (!met.has(key) && !live.includes(key.split(".").at(-1) as string))
          wrong.add(`${key}: no example shows a part it describes`);
      check(!wrong.size, rule, "§5", [...wrong]);
    },
  };

  const confirmed = confirmedActions(options);
  if (!confirmed.length) delete cases.confirm_required_action_without_a_yes_sends_nothing;
  if (installed.ok && !Object.keys(installed.value.structure ?? {}).length)
    delete cases.parts_are_built_as_the_catalog_says;
  return Object.entries(cases).map(([name, body]) => ({
    name,
    timeout: CASE_TIMEOUT_MS,
    async run() {
      try {
        await body(name);
      } catch (error) {
        if (error instanceof ConformanceFailure) throw error;
        throw new ConformanceFailure(name, "§13", [error instanceof Error ? error.message : "The driver failed"]);
      }
    },
  }));
}

/** The actions marked `confirm: true`. Invalid options answer none here and fail every case when it starts. */
function confirmedActions(options: CompileValidatorOptions): readonly string[] {
  try {
    return [...actionFacts(compileValidator(options))].flatMap(([name, { confirm }]) => (confirm ? [name] : []));
  } catch {
    return [];
  }
}

const inTreeOrder = (node: UiNode): string[] => [node.id, ...(node.children ?? []).flatMap(inTreeOrder)];

/** The declared role and name (spec §5) against what the client exposes for the node itself. */
function accessibleDifference(
  catalog: Catalog,
  node: UiNode,
  { accessible }: DrawnNode,
  roles: NativeRendererSuiteOptions["fixtures"]["semantics"],
): string | undefined {
  const { a11y } = catalog.definitions.find(({ kind }) => kind === node.kind) as Definition;
  const meaning = node.props.semantics;
  let role: string | undefined = a11y.role;
  if (typeof meaning === "string") {
    role = catalog.vocabulary.semantics?.[meaning]?.role ?? roles?.[meaning as keyof typeof roles];
    if (!role) return `no role is known for semantics ${meaning}: name it in the fixtures`;
  }
  // `generic` says there is nothing to announce.
  if (role === "generic") return undefined;
  const shown = accessible.filter((entry) => entry.role === role);
  const missing = `expected the role ${role}; found ${accessible.map((entry) => entry.role).join(", ") || "none"}`;
  const prop = a11y.name;
  if (prop === undefined) return shown.length ? undefined : missing;
  const bound = node.bind?.[prop] !== undefined;
  const name = node.props[prop];
  // An optional name left out: the element is decorative and exposes nothing, or it has the role and no name.
  if (!bound && !name) {
    if (!shown.length) return accessible.length ? missing : undefined;
    const made = shown.find((entry) => entry.name);
    return made && `named ${text(made.name)}, and its ${prop} is not set`;
  }
  if (!shown.length) return missing;
  // An implementation may add to the name, such as "(irreversible)"; it may not drop it.
  const wanted = bound ? "" : String(name);
  if (shown.some(({ name }) => name !== "" && name.includes(wanted))) return undefined;
  return `${role} must be named by ${prop}${bound ? "" : `, ${text(wanted)}`}; found ${shown.map((entry) => text(entry.name)).join(", ")}`;
}

/**
 * A node, the recipe it is drawn with, the variants and overlays its table keys may name, and the states of every root
 * around its parts that has the same recipe.
 */
type Placed = {
  readonly node: UiNode;
  readonly definition: Definition;
  readonly recipe: string;
  readonly segments: readonly string[];
  readonly rootStates: readonly string[];
};
const rootOf = (node: DrawnNode | undefined) => node?.parts.find((part) => part.slot === "root");

function placedNodes(catalog: Catalog, tree: UiTree, drawnNodes: ReadonlyMap<string, DrawnNode>): Placed[] {
  const visit = (node: UiNode, around: ReadonlyMap<string, readonly string[]>): Placed[] => {
    const definition = catalog.definitions.find(({ kind }) => kind === node.kind) as Definition;
    const variant = node.variant ?? definition.defaultVariant;
    const values = nodeAxisValues(definition, node.props);
    const recipe = `${node.kind}.${joinVariant(variant, values)}`;
    const segments = ["*", variant, ...axisOverlays(axisNames(definition), values)];
    const rootStates = [...(around.get(recipe) ?? []), ...(rootOf(drawnNodes.get(node.id))?.states ?? [])];
    const inside = new Map([...around, [recipe, rootStates]]);
    return [
      { node, definition, recipe, segments, rootStates },
      ...(node.children ?? []).flatMap((child) => visit(child, inside)),
    ];
  };
  return visit(tree.root, new Map());
}

/** Every drawn part of one example against its entry in the table; `met` collects the keys that were compared. */
function structureDifferences(catalog: Catalog, tree: UiTree, surface: DrawnSurface, met: Set<string>): string[] {
  const table = new Map(resolveStructure(catalog).map((part) => [`${part.kind}.${part.variant}.${part.slot}`, part]));
  const order = cascadeStates(catalog.vocabulary);
  const drawnNodes = new Map(surface.nodes.map((node) => [node.id, node]));
  const placed = placedNodes(catalog, tree, drawnNodes);
  const placedAt = new Map(placed.map((each) => [each.node.id, each]));

  /** What the table says of a part in the states it reports; undefined when it is silent. */
  function entryNow({ recipe, rootStates }: Placed, part: DrawnPart) {
    const entry = table.get(`${recipe}.${part.slot}`);
    if (!entry) return undefined;
    const states = winningStates(order, cancelling, part.slot, part.states, rootStates).filter((s) => entry.states[s]);
    const words = combineStates(
      entry.rest,
      states.map((state) => entry.states[state] as StructureEntry),
    );
    return { states, words };
  }
  function judge(each: Placed, part: DrawnPart): string[] {
    const { node, definition, segments } = each;
    const wrong = [
      ...(definition.slots.includes(part.slot) ? [] : ["undeclared slot"]),
      ...part.states.filter((state) => state === "rest" || !order.includes(state)).map((s) => `undeclared state ${s}`),
      ...(part.hidden && part.box ? ["a hidden part is laid out"] : []),
      ...(part.hidden || part.box ? [] : ["it is not hidden, and has no box"]),
    ];
    const entry = entryNow(each, part);
    if (!entry || part.hidden || !part.box) return wrong;
    const { states, words } = entry;
    for (const state of ["rest", ...states])
      for (const segment of segments) met.add(`${node.kind}.${segment}.${part.slot}.${state}`);
    // A style prop wins over the table by design.
    const style = part.slot === "root" ? (node.style as Readonly<Record<string, unknown>> | undefined) : undefined;
    const own = (word: string) => style?.[word] !== undefined;
    return [
      ...wrong,
      ...sizeDifferences(words, part, part.box, surface, own),
      ...placeDifferences(words, part, part.box, surface, own),
      // A kind with one slot holds its children there, so their boxes show how it arranges them.
      ...(definition.slots.length === 1 ? arrangeDifferences(words, childBoxes(node), own) : []),
    ];
  }
  const childBoxes = (node: UiNode): Box[] =>
    (node.children ?? []).flatMap((child) => {
      const root = rootOf(drawnNodes.get(child.id));
      if (!root?.box) return [];
      // Only a style prop, the table or, for a kind the table is silent on, the client takes a child out of the line.
      const words = entryNow(placedAt.get(child.id) as Placed, root)?.words;
      const position = child.style?.position;
      const moved = Object.keys(child.style ?? {}).some((prop) => prop.startsWith("inset"));
      const styled = position !== "static" && (position !== "relative" || moved);
      const placed = words ? (words.place ?? words.cover) !== undefined : root.place !== "flow";
      return (position === undefined ? placed : styled) ? [] : [root.box];
    });

  return placed.flatMap((each) =>
    (drawnNodes.get(each.node.id)?.parts ?? []).flatMap((part) =>
      judge(each, part).map((problem) => `${each.node.id} ${each.recipe}.${part.slot}: ${problem}`),
    ),
  );
}

type Own = (word: string) => boolean;
const differs = (word: keyof StructureEntry, words: StructureEntry, found: unknown) =>
  `"${word}" is ${words[word]} in the catalog, ${found} on the screen`;

/** The entry's bounds, and its width and height on a part nothing stretches or squeezes. */
function sizeDifferences(words: StructureEntry, part: DrawnPart, box: Box, { rem }: DrawnSurface, own: Own): string[] {
  const px = (word: keyof StructureEntry) => (own(word) ? undefined : pixels(words[word], rem, part.em));
  const fixed = rigid(words, own);
  // A part that may only shrink can be smaller than the table says, and never larger.
  const capped = fixed || rigid({ ...words, shrink: 0 }, (word) => word !== "shrink" && own(word));
  return (["width", "height"] as const).flatMap((axis) => {
    const [low, high] = axis === "width" ? (["minWidth", "maxWidth"] as const) : (["minHeight", "maxHeight"] as const);
    const [least, most, exact] = [px(low), px(high), capped ? px(axis) : undefined];
    const [actual, floor] = [box[axis], part.floor?.[axis] ?? 0];
    // A minimum that depends on the space around may be larger than the maximum, and wins.
    const open = own(low) || (words[low] !== undefined && least === undefined);
    return [
      ...(least !== undefined && actual < least - TOLERANCE ? [differs(low, words, `${axis} ${actual}`)] : []),
      ...(most !== undefined && !open && actual > Math.max(most, least ?? 0, floor) + TOLERANCE
        ? [differs(high, words, `${axis} ${actual}`)]
        : []),
      ...(exact !== undefined &&
      (actual > Math.max(exact, floor) + TOLERANCE || (fixed && actual < Math.max(exact, floor) - TOLERANCE))
        ? [differs(axis, words, actual)]
        : []),
    ];
  });
}

/** The entry's `cover` and `place` against where the part is. */
function placeDifferences(words: StructureEntry, part: DrawnPart, box: Box, surface: DrawnSurface, own: Own): string[] {
  if (own("position")) return [];
  const word = words.cover ? "cover" : "place";
  const wanted = words.cover ? "cover" : words.place;
  const { width, height } = surface.window;
  const covers =
    ["width", "height", "maxWidth", "maxHeight"].some(own) ||
    (box.x <= TOLERANCE &&
      box.y <= TOLERANCE &&
      box.x + box.width >= width - TOLERANCE &&
      box.y + box.height >= height - TOLERANCE);
  return [
    ...(wanted && part.place !== wanted ? [differs(word, words, part.place)] : []),
    ...(words.cover && !covers ? [differs("cover", words, `${text(box)} in ${text(surface.window)}`)] : []),
  ];
}

/** Whether children in order run along the arrangement: apart on its axis or, when it wraps, on another line. */
function arrangeDifferences({ arrange, wrap }: StructureEntry, boxes: readonly Box[], own: Own): string[] {
  if ((arrange !== "row" && arrange !== "column") || own("direction")) return [];
  const apart = (a: Box, b: Box, along: "row" | "column") => {
    const [start, length] = along === "row" ? (["x", "width"] as const) : (["y", "height"] as const);
    return a[start] + a[length] <= b[start] + TOLERANCE || b[start] + b[length] <= a[start] + TOLERANCE;
  };
  const wraps = wrap === "wrap" || own("wrap");
  const across = arrange === "row" ? "column" : "row";
  const wrong = boxes.findIndex((box, i) => {
    const last = boxes[i - 1];
    return last && !apart(last, box, arrange) && !(wraps && apart(last, box, across));
  });
  if (wrong < 0) return [];
  return [`"arrange" is ${arrange} in the catalog, and children ${wrong} and ${wrong + 1} overlap along it`];
}
