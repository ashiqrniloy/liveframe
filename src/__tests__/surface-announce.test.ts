// The surface core's announcement queue (plan 048 Task 11, design A.1–A.6): bounds, order, the gap and drops.
// Drawing the live regions is each adapter's; `surface-live-browser.test.ts` proves it in a browser.
import { expect, test } from "bun:test";
import { compileValidator, type UiTree, validateCatalog } from "@arnilo/liveframe";
import { createSurfaceCore, type SurfaceCoreOptions, type SurfaceEvent } from "@arnilo/liveframe/surface";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "./fixtures/widgets/index.ts";

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest: proofWidgets[0]?.manifest });
const tree: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children: [{ id: "root/toast", kind: "text", props: { text: "t" } }] },
};

/** Timers the test runs by hand, in the order they were set. */
function fakeTimers() {
  const due: { run: () => void; ms: number }[] = [];
  return {
    due,
    timers: {
      setTimeout: (run: () => void, ms: number) => {
        const entry = { run, ms };
        due.push(entry);
        return entry;
      },
      clearTimeout: (handle: unknown) => {
        const index = due.indexOf(handle as (typeof due)[number]);
        if (index >= 0) due.splice(index, 1);
      },
    },
    /** Runs the earliest timer. */
    tick() {
      due.shift()?.run();
    },
  };
}

function rig(extra: Partial<SurfaceCoreOptions> = {}) {
  const clock = fakeTimers();
  const seen: SurfaceEvent[] = [];
  const intents: unknown[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void seen.push(event),
    timers: clock.timers,
    ...extra,
  });
  core.accept(tree);
  const toast = core.snapshot().root?.items[0];
  if (!toast) throw new Error("Missing toast");
  const spoken: [string, string][] = [];
  const speak = () => core.speak((text, priority) => void spoken.push([priority, text]));
  return { core, clock, seen, intents, toast, spoken, speak };
}

test("announcement_is_spoken_in_order_and_cleared_between_so_a_repeat_speaks_again", () => {
  const { clock, toast, spoken, speak, intents } = rig();
  toast.announce("Saved");
  toast.announce("Saved");
  toast.announce("Failed", { priority: "assertive" });
  // Nothing is written before the adapter's regions can be heard.
  expect(spoken).toEqual([]);
  speak();
  expect(spoken).toEqual([["polite", "Saved"]]);
  expect(clock.due.map((entry) => entry.ms)).toEqual([150]);
  while (clock.due.length) clock.tick();
  expect(spoken).toEqual([
    ["polite", "Saved"],
    ["polite", ""],
    ["polite", "Saved"],
    ["polite", ""],
    ["assertive", "Failed"],
    ["assertive", ""],
  ]);
  // An announcement is not an intent and reaches no host (law 4).
  expect(intents).toEqual([]);
});

test("announcement_queue_drops_the_oldest_with_an_event_when_full", () => {
  const { toast, seen, spoken, speak, clock } = rig();
  for (let i = 1; i <= 10; i++) toast.announce(`Message ${i}`);
  expect(seen).toEqual([
    { type: "announcement-dropped", nodeId: "root/toast", reason: "queue-full" },
    { type: "announcement-dropped", nodeId: "root/toast", reason: "queue-full" },
  ]);
  // The event carries no message text: events never hold user data.
  expect(JSON.stringify(seen)).not.toContain("Message");
  speak();
  while (clock.due.length) clock.tick();
  expect(spoken.filter(([, text]) => text).map(([, text]) => text)).toEqual(
    Array.from({ length: 8 }, (_, i) => `Message ${i + 3}`),
  );
});

test("announcement_rejects_an_empty_or_overlong_message_and_an_unknown_priority", () => {
  const { toast } = rig();
  // 256 code points is the limit, counted as code points, not UTF-16 units.
  expect(() => toast.announce("😀".repeat(256))).not.toThrow();
  for (const bad of ["", "a".repeat(257), 42 as unknown as string])
    expect(() => toast.announce(bad)).toThrow(expect.objectContaining({ name: "RendererError" }));
  expect(() => toast.announce("ok", { priority: "rude" as "polite" })).toThrow(
    expect.objectContaining({ name: "RendererError" }),
  );
});

test("stopping_keeps_the_rest_queued_and_cancels_the_gap", () => {
  const { toast, spoken, speak, clock } = rig();
  toast.announce("One");
  toast.announce("Two");
  const stop = speak();
  stop();
  expect(clock.due).toEqual([]);
  speak();
  while (clock.due.length) clock.tick();
  expect(spoken.filter(([, text]) => text).map(([, text]) => text)).toEqual(["One", "Two"]);
});

test("a_core_without_timers_writes_each_announcement_at_once", () => {
  const { toast, spoken, speak } = rig({ timers: undefined });
  speak();
  toast.announce("One");
  toast.announce("Two");
  expect(spoken).toEqual([
    ["polite", "One"],
    ["polite", "Two"],
  ]);
});
