// The drag, drop and reorder helpers in a real browser (spec §11), over stub nodes that record what they raise and
// announce. Two surfaces, `p` and `q`, each hold a drop target for tasks; `p` also holds one for notes.
import { type DragNode, type DragStep, dragSource, dropTarget, reorderable } from "../../dom/drag.ts";

type Raised = { readonly node: string; readonly event: string; readonly value: unknown };
const raised: Raised[] = [];
const spoken: string[] = [];
const clicks: string[] = [];

function stub(domId: string, extra: Partial<DragNode> = {}): DragNode {
  return {
    domId,
    emit: ((event: string, value: unknown) => void raised.push({ node: domId, event, value })) as DragNode["emit"],
    announce: (message) => void spoken.push(message),
    ...extra,
  };
}
const describe = (step: DragStep) =>
  step.type === "lifted"
    ? `lifted ${step.key}`
    : step.type === "moved"
      ? `${step.key} before ${step.before || "end"}`
      : step.type === "over"
        ? `over ${step.target ?? "nothing"}`
        : step.type;

function element(tag: string, id: string, text: string): HTMLElement {
  const created = document.createElement(tag);
  created.id = id;
  created.textContent = text;
  created.style.cssText = "display:block;height:40px;margin:4px;border:1px solid";
  return created;
}

const list = element("div", "p:root/list", "");
list.style.height = "auto";
const items = ["a", "b", "c"].map((key) => {
  const item = element("div", `p:root/list/${key}`, `Item ${key}`);
  item.tabIndex = 0;
  item.addEventListener("click", () => clicks.push(key));
  return item;
});
list.append(...items);
const source = element("div", "p:root/card", "Task t1");
source.tabIndex = 0;
const bin = element("div", "p:root/bin", "Bin");
const notes = element("div", "p:root/notes", "Notes");
const other = element("div", "q:root/bin", "Other surface's bin");
/** With `?shadow`, `p` and `q` each draw in their own open shadow root, and a third surface `r` in the light DOM. */
const shadowed = location.search === "?shadow";
const light = element("div", "r:root/bin", "Light surface's bin");
if (shadowed) {
  const shadow = (...children: HTMLElement[]) => {
    const host = document.body.appendChild(document.createElement("div"));
    host.attachShadow({ mode: "open" }).append(...children);
  };
  shadow(list, source, bin, notes);
  shadow(other);
  document.body.append(light);
} else document.body.append(list, source, bin, notes, other);

const stops = {
  list: reorderable(list, {
    node: stub("p:root/list"),
    event: "onReorder",
    items: () => items.map((item) => ({ key: item.id.slice("p:root/list/".length), element: item })),
    describe,
  }),
  source: dragSource(source, { node: stub("p:root/card", { drag: { type: "task", value: "t1" } }), describe }),
  bin: dropTarget(bin, {
    node: stub("p:root/bin", { drop: { event: "onDrop", accepts: ["task"], offers: ["t1"] } }),
  }),
  notes: dropTarget(notes, {
    node: stub("p:root/notes", { drop: { event: "onDrop", accepts: ["note"], offers: [] } }),
  }),
  other: dropTarget(other, {
    node: stub("q:root/bin", { drop: { event: "onDrop", accepts: ["task"], offers: ["t1"] } }),
  }),
  light: shadowed
    ? dropTarget(light, {
        node: stub("r:root/bin", { drop: { event: "onDrop", accepts: ["task"], offers: ["t1"] } }),
      })
    : () => {},
};

declare global {
  interface Window {
    dragTest: {
      take(): { raised: Raised[]; spoken: string[]; clicks: string[] };
      state(): {
        focused: string | undefined;
        lifted: string[];
        over: string[];
        transforms: string[];
        touch: string[];
      };
      dispose(): void;
    };
  }
}
window.dragTest = {
  take() {
    const taken = { raised: [...raised], spoken: [...spoken], clicks: [...clicks] };
    raised.length = spoken.length = clicks.length = 0;
    return taken;
  },
  state() {
    const all = [...items, source, bin, notes, other, light];
    return {
      focused: (document.activeElement?.shadowRoot?.activeElement ?? document.activeElement)?.id,
      lifted: all.filter((e) => e.hasAttribute("data-drag-lifted")).map((e) => e.id),
      over: all.filter((e) => e.hasAttribute("data-drag-over")).map((e) => e.id),
      transforms: [...items, source].map((e) => e.style.transform),
      touch: [...items, source].map((e) => e.style.touchAction),
    };
  },
  dispose() {
    for (const stop of Object.values(stops)) stop();
  },
};
