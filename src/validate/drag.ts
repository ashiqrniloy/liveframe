// A node's `drag` and `drop` fields (spec §10): the per-node check the compiled node check runs, the tree-level check
// over the entries a walk collected (the source budget and the payload fit), and the payload index, the one answer to
// "what does this tree offer" that the fit check, the surface core's `emit` and `checkOffered` all use.
import type { LiveframeError } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import type { Definition } from "../formats/catalog.ts";
import {
  DRAG_TYPE_PATTERN,
  type DragValue,
  dropSchema,
  isDragValue,
  MAX_DRAG_VALUE,
  MAX_TREE_DRAGS,
} from "../formats/drag.ts";
import { carriesValue } from "../formats/events.ts";
import { reject } from "./checks.ts";
import { compileSchema, type SchemaSink } from "./schema.ts";

/** Checks a node's `drag` and `drop` against its kind; the node object is already known to be a record. */
export type DragCheck = (node: Readonly<Record<string, unknown>>, sink: SchemaSink) => boolean;

/** The carries of a drop event: one scalar (spec §5). */
export type DropCarries = "string" | "number" | "integer" | "boolean";

const dropShape = compileSchema(dropSchema);
const DRAG_EXPECTED = `{ type, value }: a payload type and a string of at most ${MAX_DRAG_VALUE} characters, a finite number or a boolean`;

/** A kind's drop events, by name, with the scalar each carries. */
export function dropEvents(definition: Definition): ReadonlyMap<string, DropCarries> {
  const found = new Map<string, DropCarries>();
  for (const [name, event] of Object.entries(definition.events))
    if (event.role === "drop") found.set(name, event.carries as DropCarries);
  return found;
}

/** One kind's `drag` and `drop` check: a source only on a draggable kind, a target naming a drop event it offers. */
export function compileDrag(definition: Definition): DragCheck {
  const draggable = definition.draggable === true;
  const drops = dropEvents(definition);
  return (node, sink) => {
    let valid = true;
    if (Object.hasOwn(node, "drag"))
      if (!draggable) valid = reject(sink, "/drag", `no drag: kind ${definition.kind} is not draggable`);
      else if (!isDrag(node.drag)) valid = reject(sink, "/drag", DRAG_EXPECTED);
    if (Object.hasOwn(node, "drop") && !checkDrop(node, drops, sink)) valid = false;
    return valid;
  };
}

function isDrag(value: unknown): boolean {
  if (!isRecord(value)) return false;
  for (const key in value) if (key !== "type" && key !== "value") return false;
  return typeof value.type === "string" && DRAG_TYPE_PATTERN.test(value.type) && isDragValue(value.value);
}

function checkDrop(
  node: Readonly<Record<string, unknown>>,
  drops: ReadonlyMap<string, DropCarries>,
  sink: SchemaSink,
): boolean {
  const start = sink.errors.length;
  if (!dropShape(node.drop, "", sink)) {
    for (let i = start; i < sink.errors.length; i++) {
      const error = sink.errors[i];
      if (error) sink.errors[i] = { ...error, pointer: `/drop${error.pointer}` };
    }
    return false;
  }
  const { event } = node.drop as { event: string };
  const offered = isRecord(node.events) && Object.hasOwn(node.events, event);
  if (offered && drops.has(event)) return true;
  const names = [...drops.keys()].filter((name) => isRecord(node.events) && Object.hasOwn(node.events, name));
  return reject(sink, "/drop/event", `a drop event this node offers: ${names.join(", ") || "none"}`);
}

/** @internal A drag source a walk accepted, as the record keeps it (spec §10). */
export type DragEntry = { readonly nodeId: string; readonly type: string; readonly value: DragValue };
/** @internal A drop target a walk accepted: the types it accepts and the scalar its drop event carries. */
export type DropEntry = { readonly nodeId: string; readonly accepts: readonly string[]; readonly carries: DropCarries };

/** @internal The payload index: by type, each offered value and the first source in tree order that offers it. */
export type Payloads<E extends DragEntry = DragEntry> = ReadonlyMap<string, ReadonlyMap<DragValue, E>>;

/** @internal What the sources offer, indexed once (spec §10). The only implementation of "what this tree offers". */
export function offeredPayloads<E extends DragEntry>(sources: Iterable<E>): Payloads<E> {
  const index = new Map<string, Map<DragValue, E>>();
  for (const source of sources) {
    const values = index.get(source.type) ?? new Map<DragValue, E>();
    index.set(source.type, values);
    if (!values.has(source.value)) values.set(source.value, source);
  }
  return index;
}

/** @internal Whether `value` is a payload some source in `payloads` offers under one of `accepts`. */
export function offers(payloads: Payloads, accepts: readonly string[], value: unknown): boolean {
  if (!isDragValue(value)) return false;
  for (const type of accepts) if (payloads.get(type)?.has(value)) return true;
  return false;
}

/**
 * @internal The tree's drag rules over the entries a walk collected in tree order: at most 512 sources, and every
 * source whose type some drop accepts offers a value that fits that drop event's `carries` (spec §10). `report`
 * returns true to stop.
 */
export function checkPayloads<E extends DragEntry>(
  sources: readonly E[],
  targets: readonly DropEntry[],
  report: (entry: E, kind: LiveframeError["kind"], expected: string) => boolean,
): void {
  if (!sources.length) return;
  if (sources.length > MAX_TREE_DRAGS) {
    report(sources[MAX_TREE_DRAGS] as E, "limit-exceeded", `at most ${MAX_TREE_DRAGS} drag sources in a tree`);
    return;
  }
  if (!targets.length) return;
  // Each type's carries, with the first drop that declares it; one drop event carries one scalar.
  const takers = new Map<string, Map<DropCarries, string>>();
  for (const target of targets)
    for (const type of target.accepts) {
      const carries = takers.get(type) ?? new Map<DropCarries, string>();
      takers.set(type, carries);
      if (!carries.has(target.carries)) carries.set(target.carries, target.nodeId);
    }
  const index = offeredPayloads(sources);
  for (const source of sources) {
    const carries = takers.get(source.type);
    // Each offered value is checked once, at its first source in tree order.
    if (!carries || index.get(source.type)?.get(source.value) !== source) continue;
    for (const [scalar, nodeId] of carries)
      if (!carriesValue(scalar, source.value)) {
        const expected = `a payload its drop event can carry (${scalar}): drop ${nodeId} accepts type ${source.type}`;
        if (report(source, "invalid-prop", expected)) return;
        break;
      }
  }
}

/** @internal Whether the entries keep the tree's drag rules (`checkPayloads`) without reporting. */
export function payloadsHold(sources: readonly DragEntry[], targets: readonly DropEntry[]): boolean {
  let holds = true;
  checkPayloads(sources, targets, () => {
    holds = false;
    return true;
  });
  return holds;
}

/** @internal A node's drag source as an entry, or undefined when its `drag` is malformed (the node check's to report). */
export function dragEntry(node: Readonly<Record<string, unknown>>, nodeId: string): DragEntry | undefined {
  const { drag } = node;
  return isRecord(drag) && typeof drag.type === "string" && isDragValue(drag.value)
    ? { nodeId, type: drag.type, value: drag.value }
    : undefined;
}

/** @internal A node's drop target as an entry, when its `drop` names one of its kind's drop events. */
export function dropEntry(
  node: Readonly<Record<string, unknown>>,
  nodeId: string,
  drops: ReadonlyMap<string, DropCarries> | undefined,
): DropEntry | undefined {
  const { drop } = node;
  if (!drops || !isRecord(drop) || typeof drop.event !== "string" || !Array.isArray(drop.accepts)) return undefined;
  const carries = drops.get(drop.event);
  const accepts = drop.accepts.filter((type): type is string => typeof type === "string");
  return carries ? { nodeId, accepts, carries } : undefined;
}
