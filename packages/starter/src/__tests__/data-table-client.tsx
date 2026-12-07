import { compileValidator, type Intent, type Json, type UiTree } from "@arnilo/liveframe";
import { createRenderer } from "@arnilo/liveframe/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { catalog } from "../catalog.ts";
import { designSystem } from "../design-system.ts";
import { implementations } from "../implementations.tsx";
import { themes } from "../themes.ts";
import { capabilities, manifest } from "./host.ts";

// The `dataTable` page: an app fetcher over a generated collection, the view state the app saves, and the intents raised.
const { Surface } = createRenderer({ catalog, implementations });
const validator = compileValidator({ catalog, capabilities, manifest });
const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
const record = { intents: [] as Intent[], reads: 0, saved: {} as Record<string, Json> };

/**
 * Draws `json` over a collection of `count` rows, `Row 0` to `Row count-1`; the cursor is the next offset. The fetcher
 * answers at once, as the viewer: a real one would authorise the handle on every page.
 */
function mount(json: string, count: number, viewState: Record<string, Json> = {}) {
  record.intents.length = 0;
  record.reads = 0;
  record.saved = viewState;
  const tree = JSON.parse(json) as UiTree;
  flushSync(() =>
    root.render(
      <Surface
        tree={tree}
        validator={validator}
        theme={themes[0]}
        designSystem={designSystem}
        fallback={<p>Unavailable</p>}
        onIntent={(intent) => {
          record.intents.push(intent);
        }}
        resources={async ({ cursor, limit }) => {
          record.reads++;
          const from = cursor === undefined ? 0 : Number(cursor);
          const to = Math.min(count, from + limit);
          const rows = Array.from({ length: to - from }, (_, i) => ({
            id: `r${from + i}`,
            title: `Row ${from + i}`,
            owner: (from + i) % 2 ? "Ada" : "Grace",
          }));
          return to < count ? { rows, next: String(to) } : { rows };
        }}
        viewState={viewState}
        onViewState={(next) => {
          record.saved = { ...next };
        }}
      />,
    ),
  );
}

/** Unmounts, as a reload does: nothing of the table survives but what the app saved. */
function unmount() {
  flushSync(() => root.render(null));
}

declare global {
  interface Window {
    tables: { mount: typeof mount; unmount: typeof unmount; record: typeof record };
  }
}
window.tables = { mount, unmount, record };
