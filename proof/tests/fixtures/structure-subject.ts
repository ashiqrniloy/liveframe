import type { UiNode, UiTree } from "@arnilo/liveframe";
import { examples } from "../../../src/__tests__/fixtures/conformance/index.ts";
import { primitives, systems, themes } from "../../css/sheets.ts";
import type { Drawing, Subject } from "../../scripts/compare-structure.ts";
import { browserExamples, fixtures } from "./conformance.ts";

const text = (id: string, value: string): UiNode => ({ id, kind: "text", props: { text: value } });
const disclosure = (id: string, children: UiNode[]): UiNode => ({
  id,
  kind: "disclosure",
  props: { label: "More" },
  children,
});
/** What no scenario draws: grids taller than their rows, a word wider than its track, and elements inside their own kind. */
const gallery: UiTree = {
  format: "liveframe/1",
  catalogId: "proof.ui@1",
  surfaceId: "structure/gallery",
  revision: 0,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/tall",
        kind: "grid",
        props: {},
        style: { height: "space.7" },
        children: [
          { id: "root/tall/a", kind: "box", variant: "callout", props: {}, children: [text("root/tall/a/t", "Short")] },
          { id: "root/tall/b", kind: "box", variant: "plate", props: {}, children: [text("root/tall/b/t", "Plate")] },
        ],
      },
      {
        id: "root/callout",
        kind: "box",
        variant: "callout",
        props: {},
        style: { width: "space.7", height: "space.7" },
        children: [text("root/callout/t", "Anunbreakablewordthatislongerthanitstrackcanbe")],
      },
      {
        id: "root/row",
        kind: "inline",
        props: {},
        style: { width: "space.7" },
        children: [
          { id: "root/row/icon", kind: "icon", props: { name: "check" } },
          { id: "root/row/ghost", kind: "button", variant: "ghost", props: { label: "Two words on two lines" } },
          { id: "root/row/switch", kind: "switch", props: { label: "On", checked: true } },
          text("root/row/t", "Anunbreakablewordthatislong"),
        ],
      },
      {
        id: "root/heading",
        kind: "heading",
        props: { text: "A heading long enough to take two lines at a narrow width of the page", level: 2 },
      },
      // Parts standing in a line of text, where a part that hugs and one that does not differ.
      {
        id: "root/line",
        kind: "box",
        props: {},
        children: [
          text("root/line/t", "In a line "),
          { id: "root/line/icon", kind: "icon", props: { name: "check" } },
          { id: "root/line/button", kind: "button", props: { label: "Default" } },
          { id: "root/line/danger", kind: "button", variant: "danger", props: { label: "Danger" } },
          { id: "root/line/check", kind: "checkbox", props: { label: "Check" } },
          { id: "root/line/switch", kind: "switch", props: { label: "Switch" } },
        ],
      },
      disclosure("root/outer", [disclosure("root/outer/inner", [text("root/outer/inner/t", "Inside")])]),
    ],
  },
};
const strip = (node: UiNode): UiNode => {
  const { events: _, ...rest } = node;
  return node.children ? { ...rest, children: node.children.map(strip) } : rest;
};

/** The proof: every scenario, every state of every kind, and the gallery, under both design systems. */
export async function proofSubject(): Promise<Subject> {
  const drawings: Drawing[] = [
    ...[...examples, gallery].map((tree) => ({ name: tree.surfaceId, tree })),
    // These trees come from another manifest, whose actions this page does not offer; events draw nothing.
    ...browserExamples.map((tree) => ({ name: tree.surfaceId, tree: { ...tree, root: strip(tree.root) } })),
    ...Object.entries(fixtures.states ?? {}).map(([name, { tree, drive }]) => ({
      name,
      tree: { ...tree, root: strip(tree.root) },
      drive,
    })),
  ];
  return {
    client: new URL("../../host/structure-client.tsx", import.meta.url).pathname,
    drawings,
    styles: (["certified", "rack"] as const).map((name) => ({
      theme: { id: themes[name].id, version: themes[name].version },
      designSystem: { id: systems[name].id, version: systems[name].version },
    })),
    before: await Bun.file(new URL("./primitives-before-structure.css", import.meta.url)).text(),
    after: primitives,
  };
}
