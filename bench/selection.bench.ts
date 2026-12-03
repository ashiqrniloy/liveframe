import { strict as assert } from "node:assert";
import { budget, metric, timed } from "./metrics.ts";

// Reuse the production proof measurement, including both design systems and its browser assertions.
const child = Bun.spawn({
  cmd: [
    "bun",
    "test",
    "--conditions",
    "liveframe:source",
    "proof/tests/renderer-browser.test.tsx",
    "--test-name-pattern",
    "^(selection_rerender_cost_is_recorded_in_production|focus_continuity_selection_cost_is_recorded_in_production|live_filter_50_rows_no_round_trip)$",
  ],
  stdout: "pipe",
  stderr: "pipe",
  timeout: 120_000,
});
const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
assert.equal(await child.exited, 0, out + err);
const matches = [...(out + err).matchAll(/679-node selection (\w+) production: (\[.*?\]) ms/g)];
assert.equal(matches.length, 2, out + err);
for (const [, system, json] of matches) {
  const samples: { react: number; validation: number; wall: number }[] = JSON.parse(json as string);
  assert.equal(samples.length, 10);
  for (const field of ["react", "validation", "wall"] as const) {
    const values = samples.map((sample) => sample[field]).toSorted((a, b) => a - b);
    assert(values.every((value) => Number.isFinite(value) && value > 0));
    metric(`${system}.${field}Ms`, ((values[4] as number) + (values[5] as number)) / 2);
  }
}

const focus = [...(out + err).matchAll(/679-node focus continuity (false|true): median ([\d.]+) ms/g)];
assert.equal(focus.length, 2, out + err);
for (const [, mode, median] of focus) {
  assert(Number.isFinite(Number(median)) && Number(median) > 0);
  metric(`focusContinuity.${mode}.wallMs`, Number(median));
}

const liveFilterMatch = (out + err).match(/keystroke flipping 9 of 50 rows median ([\d.]+) ms/);
assert(liveFilterMatch?.[1], out + err);
const liveFilterMedianMs = Number(liveFilterMatch[1]);
assert(Number.isFinite(liveFilterMedianMs) && liveFilterMedianMs > 0);
metric("liveFilter.medianMs", liveFilterMedianMs);
budget(
  liveFilterMedianMs <= 4,
  `live_filter_50_rows_no_round_trip median ${liveFilterMedianMs.toFixed(3)} ms exceeds 4 ms`,
  "wall",
);

const emptyRowMatch = (out + err).match(/keystroke flipping 9 of 50 rows beside an empty row median ([\d.]+) ms/);
assert(emptyRowMatch?.[1], out + err);
const emptyRowMedianMs = Number(emptyRowMatch[1]);
assert(Number.isFinite(emptyRowMedianMs) && emptyRowMedianMs > 0);
metric("liveFilter.emptyRow.medianMs", emptyRowMedianMs);
budget(
  emptyRowMedianMs <= 4,
  `live_filter_50_rows_no_round_trip with an empty row median ${emptyRowMedianMs.toFixed(3)} ms exceeds 4 ms`,
  "wall",
);

// A membership write on a 256-member local array (plan 047 Task 3): one array copy and one rebuild of its readers.
{
  const { arr, compileValidator, obj, str, validateCatalog } = await import("../src/index.ts");
  const { createSurfaceCore } = await import("../src/surface/index.ts");
  const catalogJson = (await import("../src/__tests__/fixtures/proof/catalog.json")).default;
  const installed = validateCatalog(catalogJson);
  assert(installed.ok);
  const expanded = arr(str({ maxLength: 8 }), { maxItems: 256, uniqueItems: true });
  const members = Array.from({ length: 255 }, (_, i) => `m${i}`);
  const validator = compileValidator({
    catalog: catalogJson,
    capabilities: { format: "liveframe-capabilities/1", actions: {}, sources: {} },
    manifest: {
      format: "liveframe-manifest/1",
      id: "bench",
      version: "1.0.0",
      catalogId: installed.value.catalogId,
      params: obj({}),
      state: obj({}),
      context: obj({}),
      initialState: {},
      sources: {},
      actions: [],
      local: obj({ expanded }),
      initialLocal: { expanded: members },
    },
  });
  const core = createSurfaceCore({ catalog: installed.value, validator, onIntent: () => undefined });
  core.accept({
    format: "liveframe/1",
    catalogId: installed.value.catalogId,
    surfaceId: "bench",
    revision: 1,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        {
          id: "root/t",
          kind: "button",
          props: { label: "t" },
          events: { onPress: { type: "setLocal", key: "expanded", op: "toggle", value: "x" } },
        },
        { id: "root/r", kind: "text", props: { text: "r" }, when: { $contains: [{ $path: "local.expanded" }, "x"] } },
      ],
    },
  });
  const toggle = () => core.snapshot().root?.items[0]?.emit("onPress");
  const samples = Array.from({ length: 11 }, () => timed(toggle, 200).wallMs).toSorted((a, b) => a - b);
  metric("localToggle.256.medianMs", samples[5] as number);
}
