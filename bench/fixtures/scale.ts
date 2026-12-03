import catalog from "../../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "../../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { Button, Heading, Inline, Stack, Text } from "../../src/__tests__/fixtures/widgets/ui.gen.ts";
import { compileValidator, obj, str, type UiNode, type UiTree } from "../../src/index.ts";
import { action, state, type WidgetProps } from "../../src/sdk/index.ts";
import { jsx, jsxs } from "../../src/sdk/jsx-runtime.ts";

/**
 * Adopter-scale trees for `bench/scale.bench.ts` (plan 049 Task 4): the proof's queue (a heading over a list of rows,
 * each an inline of three texts and three buttons, as `src/__tests__/fixtures/validator.ts` reconstructs it) at any
 * number of rows. A tree has `3 + 7 × rows` nodes, so the row count is the parameter.
 */

/** Nodes in a queue tree of `rows` rows. */
export const queueNodes = (rows: number): number => 3 + 7 * rows;

/** 713 rows: 4,994 nodes, the largest queue within `DEFAULT_LIMITS.nodes` (5,000). One more row is 5,001. */
export const CAP_ROWS = 713;

/** 96 rows: 675 nodes, the size of the realistic agent-home rows (679) that the cap rows are compared with. */
export const REALISTIC_ROWS = 96;

export type QueueRow = { readonly id: string; readonly title: string; readonly detail: string; readonly owner: string };

/** The data of `rows` rows, in id order. */
export const queueRows = (rows: number): QueueRow[] =>
  Array.from({ length: rows }, (_, i) => ({
    id: `task:${i}`,
    title: `Synthetic task ${i}`,
    detail: "Waiting on you",
    owner: "You",
  }));

/**
 * The validator for the queue: the `synthetic-queue` manifest of `src/__tests__/fixtures/render-workloads.ts`, its
 * `rows` source widened to 1,000 rows so the cap tree's data fits.
 */
export function queueValidator() {
  return compileValidator({
    catalog,
    capabilities: {
      ...capabilities,
      sources: {
        ...capabilities.sources,
        "benchmark.rows": {
          description: "Scale benchmark rows",
          params: obj({}),
          result: {
            type: "array",
            maxItems: 1000,
            items: obj({
              id: str({ maxLength: 128 }),
              title: str({ maxLength: 128 }),
              detail: str({ maxLength: 128 }),
              owner: str({ maxLength: 128 }),
            }),
          },
        },
      },
    },
    manifest: {
      format: "liveframe-manifest/1",
      id: "scale-queue",
      version: "1.0.0",
      catalogId: catalog.catalogId,
      params: obj({}),
      context: obj({}),
      state: obj({ selected: str({ maxLength: 128 }) }),
      initialState: { selected: "task:0" },
      sources: { rows: { source: "benchmark.rows", params: {} } },
      actions: ["tasks.claim", "tasks.escalate"],
    },
  });
}

/** One row's node, with the ids the SDK gives it. */
function rowNode({ id, title, detail, owner }: QueueRow): UiNode {
  const at = `root/rows/${id}`;
  return {
    id: at,
    kind: "inline",
    props: {},
    style: { gap: "space.2" },
    children: [
      { id: `${at}/title`, kind: "text", props: { text: title } },
      { id: `${at}/detail`, kind: "text", props: { text: detail } },
      { id: `${at}/owner`, kind: "text", props: { text: owner } },
      {
        id: `${at}/select`,
        kind: "button",
        props: { label: "Select" },
        events: { onPress: { type: "setState", key: "selected", value: id } },
      },
      {
        id: `${at}/claim`,
        kind: "button",
        props: { label: "Claim" },
        events: { onPress: { type: "action", name: "tasks.claim", args: { id } } },
      },
      {
        id: `${at}/escalate`,
        kind: "button",
        props: { label: "Escalate" },
        events: { onPress: { type: "action", name: "tasks.escalate", args: { id, reason: "Needs help" } } },
      },
    ],
  };
}

/** The queue tree of `rows` rows, unvalidated: the caller validates it. `reversed` lists the same rows last first. */
export function queueTree(rows: number, options: { revision?: number; reversed?: boolean } = {}): UiTree {
  const data = queueRows(rows);
  if (options.reversed) data.reverse();
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "proof",
    revision: options.revision ?? 0,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      style: { gap: "space.3" },
      children: [
        { id: "root/heading", kind: "heading", props: { text: "Waiting on you", level: 2 } },
        { id: "root/rows", kind: "stack", props: {}, children: data.map(rowNode) },
      ],
    },
  };
}

/** The same queue as widget code, for `render()`: its tree equals `queueTree` for the same rows. */
export function queueWidget({
  data,
}: WidgetProps<object, { selected: string }, { rows: readonly QueueRow[] }, object>) {
  return jsxs(Stack, {
    gap: "space.3",
    children: [
      jsx(Heading, { text: "Waiting on you", level: 2 }),
      jsx(
        Stack,
        {
          children: data.rows.map((row) =>
            jsxs(
              Inline,
              {
                gap: "space.2",
                children: [
                  jsx(Text, { text: row.title }, "title"),
                  jsx(Text, { text: row.detail }, "detail"),
                  jsx(Text, { text: row.owner }, "owner"),
                  jsx(Button, { label: "Select", onPress: state.set("selected", row.id) }, "select"),
                  jsx(Button, { label: "Claim", onPress: action("tasks.claim", { id: row.id }) }, "claim"),
                  jsx(
                    Button,
                    { label: "Escalate", onPress: action("tasks.escalate", { id: row.id, reason: "Needs help" }) },
                    "escalate",
                  ),
                ],
              },
              row.id,
            ),
          ),
        },
        "rows",
      ),
    ],
  });
}

/** What a wrapper counts: calls, and rounds (a call that starts while none is in flight opens a round). */
export type Counted = { readonly calls: () => number; readonly rounds: () => number; readonly reset: () => void };

/**
 * `inner` with every method delayed by `ms` and counted. Every function-valued property is wrapped, so a method a
 * store gains later cannot bypass the count. Calls that overlap share a round, so `rounds()` is the round trips a
 * request waits for in sequence. Works for a `Store` and a `ServedStore` alike.
 */
export function slowStore<T extends object>(inner: T, ms: number): T & Counted {
  let calls = 0;
  let rounds = 0;
  let inFlight = 0;
  const wrapped: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(inner)) {
    if (typeof value !== "function") {
      wrapped[name] = value;
      continue;
    }
    wrapped[name] = async (...args: unknown[]) => {
      calls++;
      if (inFlight++ === 0) rounds++;
      try {
        if (ms > 0) await Bun.sleep(ms);
        return await value.apply(inner, args);
      } finally {
        inFlight--;
      }
    };
  }
  const counted: Counted = {
    calls: () => calls,
    rounds: () => rounds,
    reset: () => {
      calls = 0;
      rounds = 0;
    },
  };
  return Object.assign(wrapped, counted) as T & Counted;
}
