import { fileURLToPath } from "node:url";
import type { UiNode } from "@arnilo/liveframe";
import type { Subject } from "../../../../proof/scripts/compare-sheets.ts";
import { designSystem } from "../design-system.ts";
import { primitiveCss } from "../styles.ts";
import { themes } from "../themes.ts";
import { fixtures, hydrationExamples } from "./browser-fixtures.ts";
import { examples, tree } from "./host.ts";

const text = (id: string, value: string): UiNode => ({ id, kind: "text", props: { text: value } });
const word = "Anunbreakablewordthatislongerthanitstrackcanbe";
/** What no fixture draws: a rail, a box taller than its rows, a word wider than its track, and parts in a line of text. */
const gallery = tree("structure-gallery", {
  id: "root",
  kind: "stack",
  props: {},
  children: [
    {
      id: "root/tall",
      kind: "grid",
      props: {},
      style: { height: "size.panel" },
      children: (["default", "plate", "rule", "callout"] as const).map((variant) => ({
        id: `root/tall/${variant}`,
        kind: "box",
        variant,
        props: {},
        children: [text(`root/tall/${variant}/t`, variant === "callout" ? word : variant)],
      })),
    },
    {
      id: "root/line",
      kind: "box",
      props: {},
      children: [
        text("root/line/t", "In a line "),
        { id: "root/line/icon", kind: "icon", props: { name: "check" } },
        { id: "root/line/button", kind: "button", props: { label: "Default" } },
        { id: "root/line/check", kind: "checkbox", props: { label: "Check" } },
        { id: "root/line/switch", kind: "switch", props: { label: "Switch", checked: true } },
      ],
    },
    { id: "root/slider", kind: "slider", props: { label: word, value: 40 } },
    { id: "root/meter", kind: "meter", props: { label: word, value: 40 } },
    { id: "root/busy", kind: "progress", props: { label: "Working" } },
  ],
});

/** Every kind, every styled state and the gallery, drawn by the React and by the framework-free implementations. */
export async function starterSubjects(): Promise<{ readonly react: Subject; readonly dom: Subject }> {
  const drawings = [
    ...[...examples, ...hydrationExamples, gallery].map((drawn) => ({ name: drawn.surfaceId, tree: drawn })),
    ...Object.entries(fixtures.states ?? {}).map(([name, { tree, drive }]) => ({ name, tree, drive })),
  ];
  const subject = {
    drawings,
    styles: themes.slice(0, 1).map((theme) => ({
      theme: { id: theme.id, version: theme.version },
      designSystem: { id: designSystem.id, version: designSystem.version },
    })),
    before: await Bun.file(new URL("./primitives-0.5.0.css", import.meta.url)).text(),
    after: primitiveCss,
  };
  const client = (name: string) => fileURLToPath(new URL(name, import.meta.url));
  return {
    react: { ...subject, client: client("./client.tsx") },
    dom: { ...subject, client: client("./dom-client.ts"), query: "?bare" },
  };
}
