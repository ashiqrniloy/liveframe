// Browser half of `slot-fill-browser.test.ts`: hydrates the server-rendered layout page (`/react`) and mounts the same
// layout with `/dom`, each slot holding its own surface.
import { hydrateRoot, type Root } from "react-dom/client";
import { createDomRenderer, type DomFill, type DomSurface } from "../../dom/index.ts";
import type { UiTree } from "../../index.ts";
import {
  catalog,
  domImplementations,
  identity,
  layoutTree,
  layoutValidator,
  Page,
  type Recorded,
  SLOTS,
  type SlotName,
  slottedTree,
  slotValidators,
} from "./slot-layout.tsx";

type Slots = Partial<Record<SlotName, unknown>>;
type Entry = { readonly surface: string; readonly nodeId: string; readonly surfaceId: string };

const records: Entry[] = [];
const recoverable: string[] = [];
const record = ({ surface, origin }: Recorded) =>
  void records.push({ surface, nodeId: origin.nodeId, surfaceId: origin.surfaceId });
const initialSlots = (): Slots => Object.fromEntries(SLOTS.map((name) => [name, slottedTree(name)]));

let root: Root | undefined;
let reactSlots = initialSlots();

const { mount } = createDomRenderer({ catalog, implementations: domImplementations });
let layout: DomSurface | undefined;
const nested = new Map<string, { readonly holder: HTMLElement; readonly surface: DomSurface }>();
let fills = 0;

/** The app's `/dom` filler: one holder per name, kept, with that slot's surface mounted in it. */
const domFill: DomFill = ({ name }) => {
  fills++;
  const found = nested.get(name);
  if (found) return found.holder;
  const holder = document.createElement("div");
  const surface = mount(holder, {
    validator: slotValidators[name as SlotName],
    theme: identity,
    designSystem: identity,
    fallback: () => Object.assign(document.createElement("p"), { textContent: `Slot ${name} unavailable` }),
    onIntent: (intent, origin) => record({ surface: name, intent, origin }),
  });
  surface.update(slottedTree(name));
  nested.set(name, { holder, surface });
  return holder;
};

const slotTest = {
  hydrate() {
    const container = document.getElementById("react") as HTMLElement;
    root = hydrateRoot(
      container,
      <Page layout={layoutTree(1, { button: true })} slots={reactSlots} record={record} />,
      {
        onRecoverableError: (error) => void recoverable.push(String(error)),
      },
    );
  },
  /** Draws `layoutInput`, with `slots` replacing those slots' trees. */
  render(layoutInput: UiTree, slots: Slots = {}) {
    reactSlots = { ...reactSlots, ...slots };
    root?.render(<Page layout={layoutInput} slots={reactSlots} record={record} />);
  },
  slottedTree,
  layoutTree,
  mountDom() {
    layout = mount(document.getElementById("dom") as HTMLElement, {
      validator: layoutValidator,
      theme: identity,
      designSystem: identity,
      fallback: () => Object.assign(document.createElement("p"), { textContent: "Layout unavailable" }),
      onIntent: (intent, origin) => record({ surface: "layout", intent, origin }),
      fill: domFill,
    });
    layout.update(layoutTree(1, { button: true }));
  },
  updateDom(tree: UiTree) {
    layout?.update(tree);
  },
  updateDomSlot(name: string, tree: unknown) {
    nested.get(name)?.surface.update(tree);
  },
  refillDom() {
    const before = fills;
    layout?.set({ fill: (slot) => domFill(slot) });
    return fills - before;
  },
  records: () => records.splice(0),
  recoverable: () => [...recoverable],
};

declare global {
  interface Window {
    slotTest: typeof slotTest;
    ready: boolean;
  }
}
window.slotTest = slotTest;
window.ready = true;
