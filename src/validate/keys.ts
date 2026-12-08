// A node's `keys` field (spec §10): the per-node check the compiled node check runs, and the tree-level check
// (the shortcut budget and the certain conflicts) that every walk runs over the entries it collected.
import type { LiveframeError } from "../errors.ts";
import { at, isRecord } from "../formats/capabilities.ts";
import type { Definition } from "../formats/catalog.ts";
import {
  CHORD_EXPECTED,
  conflictText,
  MAX_NODE_SHORTCUTS,
  MAX_TREE_SHORTCUTS,
  parseChord,
  shortcutSchema,
} from "../formats/keys.ts";
import { isGated } from "./bindings.ts";
import { reject } from "./checks.ts";
import { compileSchema, type SchemaSink } from "./schema.ts";

/** Checks a node's `keys` against the node's own `events`; the node object is already known to be a record. */
export type KeysCheck = (node: Readonly<Record<string, unknown>>, sink: SchemaSink) => boolean;

const entryCheck = compileSchema(shortcutSchema);

/** One kind's `keys` check: each chord in the grammar, each naming an event the node offers that carries nothing. */
export function compileKeys(events: Definition["events"]): KeysCheck {
  const valueless = new Set(Object.keys(events).filter((name) => events[name]?.carries === "none"));
  return (node, sink) => {
    const keys = node.keys;
    if (!isRecord(keys)) return reject(sink, "/keys", `a record of 1 to ${MAX_NODE_SHORTCUTS} shortcuts by chord`);
    const offered = isRecord(node.events) ? node.events : {};
    let valid = true;
    let count = 0;
    for (const chord in keys) {
      if (!Object.hasOwn(keys, chord)) continue;
      count++;
      if (!checkShortcut(chord, keys[chord], offered, valueless, sink)) valid = false;
      if (sink.errors.length >= sink.maxErrors) return false;
    }
    if (count < 1 || count > MAX_NODE_SHORTCUTS)
      valid = reject(sink, "/keys", `a record of 1 to ${MAX_NODE_SHORTCUTS} shortcuts by chord`);
    return valid;
  };
}

/** One shortcut: its chord, its entry's shape, and its event, which the node offers and which carries nothing. */
function checkShortcut(
  chord: string,
  entry: unknown,
  offered: Readonly<Record<string, unknown>>,
  valueless: ReadonlySet<string>,
  sink: SchemaSink,
): boolean {
  const pointer = at("/keys", chord);
  if (!parseChord(chord)) return reject(sink, pointer, CHORD_EXPECTED);
  if (!checkEntry(entry, pointer, sink)) return false;
  const { event } = entry as { event: string };
  if (!Object.hasOwn(offered, event))
    return reject(
      sink,
      `${pointer}/event`,
      `an event this node offers: ${Object.keys(offered).join(", ") || "none"}`,
      "undeclared-event",
    );
  if (!valueless.has(event))
    return reject(sink, `${pointer}/event`, "an event that carries nothing (a key supplies no value)");
  return true;
}

function checkEntry(entry: unknown, pointer: string, sink: SchemaSink): boolean {
  const start = sink.errors.length;
  if (entryCheck(entry, "", sink)) return true;
  for (let i = start; i < sink.errors.length; i++) {
    const error = sink.errors[i];
    if (error) sink.errors[i] = { ...error, pointer: pointer + error.pointer };
  }
  return false;
}

/** @internal One shortcut a walk accepted, as the record keeps it (spec §10). */
export type ShortcutEntry = {
  readonly nodeId: string;
  readonly chord: string;
  /** Whether the shortcut listens across the surface, where two nodes may compete for it. */
  readonly surface: boolean;
};

/** @internal A node's shortcuts as entries, in the node's own order; a chord outside the grammar is the node check's. */
export function shortcutEntries<E>(keys: unknown, nodeId: string, make: (entry: ShortcutEntry) => E, into: E[]): void {
  if (!isRecord(keys)) return;
  for (const chord in keys) {
    const entry = Object.hasOwn(keys, chord) ? keys[chord] : undefined;
    if (isRecord(entry) && parseChord(chord)) into.push(make({ nodeId, chord, surface: entry.scope !== "node" }));
  }
}

/** @internal Whether the entries keep the tree's shortcut rules (`checkShortcuts`) without reporting. */
export function shortcutsHold(entries: readonly ShortcutEntry[], gated: ReadonlySet<string>): boolean {
  let holds = true;
  checkShortcuts(entries, gated, () => {
    holds = false;
    return true;
  });
  return holds;
}

/**
 * @internal The tree's shortcut rules over the entries a walk collected in tree order: at most 64, and no chord at
 * scope `"surface"` on two nodes neither of which is gated, `mod` and `ctrl` counting as one (spec §10). `report`
 * returns true to stop.
 */
export function checkShortcuts<E extends ShortcutEntry>(
  entries: readonly E[],
  gated: ReadonlySet<string>,
  report: (entry: E, kind: LiveframeError["kind"], expected: string) => boolean,
): void {
  if (!entries.length) return;
  const holders = new Map<string, string>();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] as E;
    if (i >= MAX_TREE_SHORTCUTS) {
      report(entry, "limit-exceeded", `at most ${MAX_TREE_SHORTCUTS} shortcuts in a tree`);
      return;
    }
    if (!entry.surface || isGated(gated, entry.nodeId)) continue;
    const chord = parseChord(entry.chord);
    if (!chord) continue;
    const key = conflictText(chord);
    const holder = holders.get(key);
    if (holder === undefined) holders.set(key, entry.nodeId);
    else if (
      holder !== entry.nodeId &&
      report(
        entry,
        "invalid-prop",
        `a chord no other always-rendered node holds at scope surface: ${holder} holds ${key}` +
          " (mod and ctrl are one chord; put a when on one of them or scope one to its node)",
      )
    )
      return;
  }
}
