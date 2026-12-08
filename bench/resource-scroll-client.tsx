// Browser half of `resource-scroll.bench.ts`: the starter's `dataTable` over a collection of a million rows, with a
// fetcher that answers at once, so a sample is the library's and the table's part of a scroll that reads a page.

import { compileValidator } from "@arnilo/liveframe";
import { createRenderer } from "@arnilo/liveframe/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { capabilities, dataTableNode, manifest, tree } from "../packages/starter/src/__tests__/host.ts";
import { catalog } from "../packages/starter/src/catalog.ts";
import { designSystem } from "../packages/starter/src/design-system.ts";
import { implementations } from "../packages/starter/src/implementations.tsx";
import { themes } from "../packages/starter/src/themes.ts";

const COUNT = 1_000_000;
const { Surface } = createRenderer({ catalog, implementations });
const validator = compileValidator({ catalog, capabilities, manifest });
const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
let reads = 0;

flushSync(() =>
  root.render(
    <Surface
      tree={tree("bench", { id: "root", kind: "stack", props: {}, children: [dataTableNode("root/rows")] })}
      validator={validator}
      theme={themes[0]}
      designSystem={designSystem}
      fallback={<p>Unavailable</p>}
      onIntent={() => {
        throw new Error("A scroll raised an intent");
      }}
      resources={async ({ cursor, limit }) => {
        reads++;
        const from = cursor === undefined ? 0 : Number(cursor);
        const to = Math.min(COUNT, from + limit);
        const rows = Array.from({ length: to - from }, (_, i) => ({
          id: `r${from + i}`,
          title: `Row ${from + i}`,
          owner: (from + i) % 2 ? "Ada" : "Grace",
        }));
        return to < COUNT ? { rows, next: String(to) } : { rows };
      }}
    />,
  ),
);

const viewport = () => document.querySelector(".lf_dataTable_default_viewport") as HTMLElement;
/** The highest row index drawn. */
const lastDrawn = () => {
  const rows = document.querySelectorAll("tbody > tr");
  return Number(/Row (\d+)/.exec(rows[rows.length - 1]?.textContent ?? "")?.[1] ?? -1);
};
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * `runs` samples, in ms: each scrolls to the end of what is loaded and waits, frame by frame, until a row of the page
 * that scroll read is drawn. The time is from the scroll to the frame that shows the row.
 */
async function measure(runs: number): Promise<{ samples: number[]; reads: number }> {
  // The first page has arrived and the reserved rows make the viewport scrollable, so a scroll raises an event.
  await until(() => lastDrawn() >= 0 && viewport().scrollHeight > viewport().clientHeight);
  const samples: number[] = [];
  // A warm-up run: until the table has measured a row it reserves no space for the loaded rows it has not drawn, so
  // the first scrolls only move its slice. After it, one scroll to the end reads the next page.
  for (let run = -1; run < runs; run++) {
    const before = reads;
    const loaded = lastDrawn();
    const started = performance.now();
    await until(() => {
      if (reads === before) viewport().scrollTop = viewport().scrollHeight;
      return reads > before && lastDrawn() > loaded;
    });
    if (run >= 0) samples.push(performance.now() - started);
  }
  return { samples, reads };
}

/** Waits frame by frame until `done`, and fails after 10 s rather than hang the bench. */
async function until(done: () => boolean) {
  for (let i = 0; i < 600; i++) {
    if (done()) return;
    await frame();
  }
  throw new Error("The table did not draw the next page within 10 s");
}

declare global {
  interface Window {
    resourceBench: { measure: typeof measure };
  }
}
window.resourceBench = { measure };
