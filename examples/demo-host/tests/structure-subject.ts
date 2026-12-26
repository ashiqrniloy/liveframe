import { fileURLToPath } from "node:url";
import type { Subject } from "../../../proof/scripts/compare-sheets.ts";
import { designSystems, themes } from "../app.ts";
import { examples } from "../conformance-host.ts";
import { sheets } from "../styles.ts";
import { fixtures, hydrationExamples } from "./conformance-fixtures.ts";

export const before = await Bun.file(new URL("./primitives-before-structure.css", import.meta.url)).text();
/** What a demo page loads now in place of `before`, in the page's order. */
export const after = `${sheets["/styles/structure.css"]}\n${sheets["/styles/primitives.css"]}`;

/** Every kind and every styled state of the demo's catalog. */
export function demoSubject(): Subject {
  const [theme] = themes;
  const [designSystem] = designSystems;
  return {
    client: fileURLToPath(new URL("../conformance-client.tsx", import.meta.url)),
    drawings: [
      ...[...examples, ...hydrationExamples].map((tree) => ({ name: tree.surfaceId, tree })),
      ...Object.entries(fixtures.states ?? {}).map(([name, { tree, drive }]) => ({ name, tree, drive })),
    ],
    styles: [
      {
        theme: { id: theme.id, version: theme.version },
        designSystem: { id: designSystem.id, version: designSystem.version },
      },
    ],
    before,
    after,
  };
}
