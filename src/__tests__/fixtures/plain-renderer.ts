// A renderer that draws plain records: no DOM, no CSS, no host API, and only the published subpaths. It measures its
// own small layout, so the boxes it reports are results and not copies of the table. Calls take and answer JSON, and
// what a promise leaves to do is done when the host runs its pending jobs. `faults` plants mistakes.
import {
  type Catalog,
  type CompileValidatorOptions,
  compileValidator,
  type DesignSystem,
  type Json,
  type ResolvedDesign,
  resolveDesign,
  type StructureEntry,
  type UiNode,
  type UiTree,
} from "@arnilo/liveframe";
import { createSurfaceCore, type NodeContext, type SurfaceCore } from "@arnilo/liveframe/surface";

export const faults = {
  "draws-rejected": "invalid_arrival_shows_only_the_fallback_and_recovers",
  "stuck-fallback": "invalid_arrival_shows_only_the_fallback_and_recovers",
  "double-emit": "interactions_raise_one_complete_intent",
  "raw-intent": "interactions_raise_one_complete_intent",
  "no-intent-id": "interactions_raise_one_complete_intent",
  "one-intent-id": "interactions_raise_one_complete_intent",
  "malformed-intents": "interactions_raise_one_complete_intent",
  "draws-gated": "when_false_node_is_not_drawn",
  "post-local": "set_local_redraws_and_never_reaches_the_host",
  frozen: "set_local_redraws_and_never_reaches_the_host",
  ungated: "confirm_required_action_without_a_yes_sends_nothing",
  deaf: "confirm_required_action_without_a_yes_sends_nothing",
  "loses-focus": "focus_and_local_state_survive_a_revision",
  "resets-local": "focus_and_local_state_survive_a_revision",
  "ignores-revisions": "focus_and_local_state_survive_a_revision",
  "ignores-mark": "focus_mark_moves_focus_once",
  "repeats-mark": "focus_mark_moves_focus_once",
  "no-name": "every_node_has_its_declared_role_and_name",
  "wrong-role": "every_node_has_its_declared_role_and_name",
  "wrong-unnamed-role": "every_node_has_its_declared_role_and_name",
  "invents-a-name": "every_node_has_its_declared_role_and_name",
  "forgets-node": "every_node_has_its_declared_role_and_name",
  "no-root-part": "every_node_has_its_declared_role_and_name",
  "reversed-nodes": "every_node_has_its_declared_role_and_name",
  "ignores-closed": "every_node_has_its_declared_role_and_name",
  empty: "every_node_has_its_declared_role_and_name",
  "no-em": "parts_are_built_as_the_catalog_says",
  "no-min-height": "parts_are_built_as_the_catalog_says",
  "no-max-width": "parts_are_built_as_the_catalog_says",
  "wrong-size": "parts_are_built_as_the_catalog_says",
  "shows-hidden": "parts_are_built_as_the_catalog_says",
  uncovered: "parts_are_built_as_the_catalog_says",
  "forgets-slot": "parts_are_built_as_the_catalog_says",
  "hides-slot": "parts_are_built_as_the_catalog_says",
  "piles-children": "parts_are_built_as_the_catalog_says",
  sideways: "parts_are_built_as_the_catalog_says",
  "ignores-state": "parts_are_built_as_the_catalog_says",
  "ignores-alternate": "parts_are_built_as_the_catalog_says",
  "first-state-wins": "parts_are_built_as_the_catalog_says",
} as const;
export type Fault = keyof typeof faults;

type Box = { x: number; y: number; width: number; height: number };
type Part = {
  readonly node: string;
  readonly recipe: string;
  readonly slot: string;
  readonly states: readonly string[];
  readonly hidden: boolean;
  readonly text: string | undefined;
  readonly inside: readonly Part[];
  box: Box | null;
};
type Drawn = { id: string; kind: string; accessible: { role: string; name: string }[]; root: Part };
type Operation = { node: string; slot?: string; do: string; text?: string };

const WINDOW = { width: 800, height: 600 };
const REM = 16;
const EM = 14;
const PAD = 4;
const GAP = 4;
const roles: Readonly<Record<string, string>> = {
  button: "button",
  textField: "textbox",
  checkbox: "checkbox",
  icon: "img",
  heading: "heading",
  disclosure: "group",
  dialog: "dialog",
};
const px = (size: unknown, whole: number): number | undefined => {
  const [, amount, unit] = /^([\d.]+)(px|rem|em|%|vw|vh)$/.exec(String(size)) ?? [];
  const units = { px: 1, rem: REM, em: EM, "%": whole / 100, vw: WINDOW.width / 100, vh: WINDOW.height / 100 };
  return amount ? Number(amount) * units[unit as keyof typeof units] : undefined;
};

let system: DesignSystem;
let planted: ReadonlySet<Fault> = new Set();
let setup: CompileValidatorOptions & { readonly confirm: boolean };
let design: ResolvedDesign;
let core: SurfaceCore;
let sent: unknown[];
let focus: string | null;
let mark: string | undefined;
/** What each input holds until the host answers with a tree. */
let held: Map<string, Json>;
let rejected: UiTree | undefined;
let failed = false;
let first: unknown;
let ids = 0;

const intentId = () => `plain-${String(planted.has("one-intent-id") ? 0 : ++ids).padStart(16, "0")}`;
function start(): void {
  core = createSurfaceCore({
    catalog: setup.catalog as Catalog,
    validator: compileValidator(setup),
    intentId,
    confirm: async () => setup.confirm || planted.has("ungated"),
    onIntent(intent, { intentId: id, ...rest }) {
      const origin = planted.has("no-intent-id") ? rest : { ...rest, intentId: id };
      sent.push({ intent, origin });
      if (planted.has("double-emit")) sent.push({ intent, origin: { ...origin, intentId: intentId() } });
    },
  });
  core.attach();
}

/** The parts of one node, as this renderer builds its kind. */
function build(context: NodeContext, position: number, inside: () => readonly Part[]): Part {
  const { id, kind, recipe, props } = context;
  const part = (slot: string, more: Partial<Part> = {}): Part => ({
    ...{ node: id, recipe, slot, states: [], hidden: false, text: undefined, inside: [], box: null },
    ...more,
  });
  const own = held.get(id);
  const label = String(props.label ?? props.text ?? "");
  const root = (states: readonly (string | false)[], more: Partial<Part>) =>
    part("root", {
      states: [position % 2 && "alternate", props.disabled === true && "disabled", ...states].filter(
        (state) => typeof state === "string",
      ),
      ...more,
    });
  if (kind === "button") {
    const icon = props.icon ? [part("icon", { text: "*" })] : [];
    return root([focus === id && "focus"], { inside: [...icon, part("label", { text: label })] });
  }
  if (kind === "textField")
    return root([], {
      inside: [part("label", { text: label }), part("input", { text: String(own ?? props.value ?? "") })],
    });
  if (kind === "checkbox") {
    const checked = Boolean(own ?? props.checked);
    const indicator = planted.has("forgets-slot")
      ? []
      : [part("indicator", { text: checked ? "x" : "", hidden: planted.has("hides-slot") })];
    return root([checked && "selected"], { inside: [...indicator, part("label", { text: label })] });
  }
  if (kind === "disclosure") {
    const open = Boolean(own ?? props.open);
    const panel = part("panel", { hidden: !open && !planted.has("ignores-closed"), inside: inside() });
    return root([open && "open"], { inside: [part("summary", { text: label }), panel] });
  }
  if (kind === "dialog") {
    const close = part("close", { text: "Close" });
    const content = part("content", { inside: [part("title", { text: label }), ...inside(), close] });
    return root([], { inside: [part("backdrop"), content] });
  }
  if (kind === "stack" || kind === "inline") return root([], { inside: inside() });
  return root([], { text: kind === "icon" ? "*" : label });
}

/** What the platform's accessibility tree would hold for the node. */
function accessible({ kind, props, events }: NodeContext): { role: string; name: string }[] {
  const meaning = props.semantics as string | undefined;
  const role = (planted.has("wrong-role") && kind === "heading" ? "paragraph" : roles[kind]) ?? meaning;
  if (!role) return [];
  const label = String(props.label ?? props.text ?? "");
  if (kind === "icon" && !label) {
    if (planted.has("wrong-unnamed-role")) return [{ role: "alert", name: "" }];
    return planted.has("invents-a-name") ? [{ role, name: "icon" }] : [];
  }
  if (planted.has("no-name") && kind === "button") return [{ role, name: "" }];
  return [{ role, name: events.onPress?.irreversible ? `${label} (irreversible)` : label }];
}

function draw(context: NodeContext, position: number, out: Drawn[], rows: NodeContext[]): Part {
  const at = out.length;
  out.push(undefined as never);
  rows.push(context);
  const root = build(context, position, () => context.items.map((item, i) => draw(item, i, out, rows)));
  out[at] = { id: context.id, kind: context.kind, accessible: accessible(context), root };
  return root;
}

function wordsOf(part: Part, root: Part): StructureEntry {
  let own = part.states;
  let around = part === root ? [] : root.states;
  if (planted.has("ignores-state")) [own, around] = [[], []];
  if (planted.has("ignores-alternate")) around = around.filter((state) => state !== "alternate");
  if (planted.has("first-state-wins") && own.includes("selected")) own = ["selected"];
  try {
    return design.part(part.recipe, part.slot, own, around).structure;
  } catch {
    // A rejected tree, drawn by a planted mistake, may name a part no catalog declares.
    return {};
  }
}

/** Lays a part out at (x, y) in `width`; answers the box it takes from the flow. */
function layout(part: Part, roots: ReadonlyMap<string, Part>, x: number, y: number, width: number, fit: boolean): Box {
  const words = wordsOf(part, roots.get(part.node) as Part);
  const nothing = { x, y, width: 0, height: 0 };
  if (part.hidden && !planted.has("shows-hidden")) return nothing;
  if (words.cover && !planted.has("uncovered")) {
    part.box = { x: 0, y: 0, ...WINDOW };
    return nothing;
  }
  const row = (words.arrange === "row") !== (planted.has("sideways") && part.recipe.startsWith("stack"));
  const pad = part.slot === "indicator" || part.recipe.startsWith("icon") ? 0 : PAD;
  let [across, along, wide, high] = [x + pad, y + pad, (part.text ?? "").length * 7, part.text ? REM : 0];
  for (const child of part.inside) {
    const box = layout(child, roots, across, along, Math.max(0, width - 2 * pad), row || words.hug === true);
    if (!box.width && !box.height) continue;
    if (row) {
      wide += (wide ? GAP : 0) + box.width;
      high = Math.max(high, box.height);
      across += box.width + GAP;
    } else {
      high += (high ? GAP : 0) + box.height;
      wide = Math.max(wide, box.width);
      along += box.height + GAP;
    }
  }
  const hugs = fit || words.hug || words.arrange === "text" || words.width === "fit";
  let w = px(words.width, width) ?? (hugs ? wide + 2 * pad : width);
  if (planted.has("wrong-size") && part.recipe.startsWith("icon")) w += 3;
  if (!planted.has("no-max-width")) w = Math.min(w, px(words.maxWidth, width) ?? Number.POSITIVE_INFINITY);
  w = Math.max(w, px(words.minWidth, width) ?? 0);
  let h = px(words.height, WINDOW.height) ?? high + 2 * pad;
  h = Math.min(h, px(words.maxHeight, WINDOW.height) ?? Number.POSITIVE_INFINITY);
  if (!planted.has("no-min-height")) h = Math.max(h, px(words.minHeight, WINDOW.height) ?? 0);
  part.box = { x, y, width: w, height: h };
  return part.box;
}

/** A context made straight from a node, as a client that validates nothing draws it. */
const unchecked = (node: UiNode): NodeContext =>
  ({
    ...{ node, id: node.id, kind: node.kind, recipe: `${node.kind}.default`, props: node.props, events: {} },
    items: (node.children ?? []).map(unchecked),
    emit: () => undefined,
  }) as unknown as NodeContext;

function screen(): { records: Drawn[]; contexts: NodeContext[]; fallback: boolean } {
  const { valid, root, tree } = core.snapshot();
  const records: Drawn[] = [];
  const contexts: NodeContext[] = [];
  let top = valid ? root : undefined;
  if (rejected) top = unchecked(rejected.root);
  if (planted.has("draws-gated") && valid && tree) top = unchecked(tree.root);
  if (!top || (planted.has("stuck-fallback") && failed)) return { records, contexts, fallback: true };
  const page = draw(top, 0, records, contexts);
  layout(page, new Map(records.map((record) => [record.id, record.root])), 0, 0, WINDOW.width, false);
  return { records, contexts, fallback: false };
}

/** A node's own parts, whatever nodes lie between them. */
function partsOf(id: string, part: Part, hidden = false): object[] {
  const covered = hidden || (part.hidden && !planted.has("shows-hidden"));
  const { slot, states } = part;
  const piled = planted.has("piles-children") && slot === "root" && id !== "root";
  const box = part.box && piled ? { ...part.box, x: 0, y: 0 } : part.box;
  const over = piled ? "over" : "flow";
  const own = {
    ...{ slot, states, place: slot === "backdrop" && !planted.has("uncovered") ? "cover" : over },
    ...{ hidden: hidden || part.hidden, box: covered ? null : box },
    ...(planted.has("no-em") ? {} : { em: EM }),
  };
  const inside = part.inside.flatMap((each) => partsOf(id, each, covered));
  return part.node === id && !(slot === "root" && planted.has("no-root-part")) ? [own, ...inside] : inside;
}

export const client = {
  /** The app's own design system, and the mistakes this run plants. */
  configure(input: { system: DesignSystem; faults: Fault[] }): void {
    system = input.system;
    planted = new Set(input.faults);
  },
  open(input: typeof setup): void {
    setup = input;
    design = resolveDesign(system, { catalog: input.catalog as Catalog, registry: {} });
    [sent, focus, mark, held, rejected, failed, first] = [[], null, undefined, new Map(), undefined, false, undefined];
    start();
  },
  show(tree: UiTree): void {
    if (planted.has("ignores-revisions") && core.snapshot().tree) return;
    if (planted.has("resets-local")) start();
    const accepted = core.accept(tree).ok;
    rejected = !accepted && planted.has("draws-rejected") ? tree : undefined;
    failed ||= !accepted;
    if (!accepted) return;
    if (planted.has("loses-focus")) focus = null;
    const next = core.snapshot().focus;
    if (next !== undefined && (next !== mark || planted.has("repeats-mark")) && !planted.has("ignores-mark"))
      focus = next;
    mark = next;
  },
  report(): unknown {
    const { records, fallback } = screen();
    // A hidden panel holds its nodes: their parts are hidden with it, and have no box.
    const shut = new Set<string>();
    const close = (part: Part, hidden: boolean): void => {
      const covered = hidden || part.hidden;
      if (covered && part.slot === "root") shut.add(part.node);
      for (const each of part.inside) close(each, covered);
    };
    if (records[0]) close(records[0].root, false);
    const nodes = records
      .filter(({ kind }) => !planted.has("empty") && !(planted.has("forgets-node") && kind === "text"))
      .map(({ id, accessible, root }) => ({
        ...{ id, accessible: shut.has(id) ? [] : accessible },
        parts: partsOf(id, root, shut.has(id) && !planted.has("shows-hidden")),
      }));
    const answer = {
      ...{ fallback, focus, window: WINDOW, rem: REM },
      nodes: planted.has("reversed-nodes") ? nodes.reverse() : nodes,
    };
    if (!planted.has("frozen") || fallback) return answer;
    first ??= answer;
    return first;
  },
  operate({ node: id, slot = "root", do: act, text = "" }: Operation): void {
    if (planted.has("deaf")) return;
    const context = screen().contexts.find((each) => each.id === id) as NodeContext;
    const { kind, props } = context;
    focus = id;
    if (act === "focus" || props.disabled) return;
    const raise = (event: string, value?: Json) => {
      const intent = context.node.events?.[event];
      const { tree } = core.snapshot();
      const origin = { surfaceId: tree?.surfaceId, revision: tree?.revision, nodeId: id, event, intentId: intentId() };
      if (planted.has("raw-intent") && intent?.type === "action") sent.push({ intent, origin });
      else {
        if (planted.has("post-local") && intent?.type === "setLocal") sent.push({ intent, origin });
        void context.emit(event, value);
      }
    };
    const turn = (event: string, prop: string) => {
      const next = !(held.get(id) ?? props[prop]);
      held.set(id, next);
      raise(event, next);
    };
    if (act === "type" && slot === "input") {
      held.set(id, text);
      raise("onChange", text);
    } else if (kind === "button") raise("onPress");
    else if (kind === "checkbox") turn("onChange", "checked");
    else if (kind === "disclosure" && slot === "summary") turn("onToggle", "open");
  },
  intents: (): unknown => (planted.has("malformed-intents") ? [null] : sent),
};
