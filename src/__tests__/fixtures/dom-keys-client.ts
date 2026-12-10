// The shortcut listener's guards in a real browser (spec §11), over a stub core that always picks `root/save`.
import { listenShortcuts } from "../../dom/keys.ts";
import type { SurfaceCore } from "../../surface/index.ts";

type Call = { readonly key: string; readonly focused: string | undefined; readonly raised: boolean };
const calls: Call[] = [];
const core = {
  snapshot: () => ({ shortcuts: [{ nodeId: "root/save", event: "onPress", key: "mod+s", scope: "surface" }] }),
  shortcut(key: string, focused?: string, allow?: (nodeId: string) => boolean) {
    // Only the chord the list holds is picked, as the real core does.
    const raised = (key === "mod+s" || key === "n") && (allow?.("root/save") ?? true);
    calls.push({ key, focused, raised });
    return raised;
  },
} as unknown as SurfaceCore;

const wrapper = document.createElement("div");
wrapper.tabIndex = -1;
wrapper.innerHTML = `<div id="p:root/box"><button id="p:root/save">Save</button><input id="p:root/field" aria-label="Field"></div>`;
const shadowHost = document.createElement("div");
const shadowRoot = shadowHost.attachShadow({ mode: "open" });
const shadowInput = document.createElement("input");
shadowInput.setAttribute("aria-label", "Nested shadow field");
shadowRoot.append(shadowInput);
wrapper.append(shadowHost);
const portal = document.createElement("div");
portal.innerHTML = `<button id="p:root/menu">Menu</button>`;
const outside = document.createElement("button");
outside.textContent = "Outside";
document.body.append(wrapper, portal, outside);
listenShortcuts(core, [wrapper, portal], "p");

declare global {
  interface Window {
    keysTest: {
      calls: Call[];
      press(
        target: string,
        init: { key: string; code: string } & Record<string, unknown>,
      ): { prevented: boolean; calls: Call[] };
    };
  }
}
window.keysTest = {
  calls,
  press(target, init) {
    calls.length = 0;
    const element =
      target === "outside"
        ? outside
        : target === "shadow-field"
          ? shadowInput
          : (document.getElementById(target) ?? wrapper);
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      composed: true,
      ...init,
    } as KeyboardEventInit);
    element.dispatchEvent(event);
    return { prevented: event.defaultPrevented, calls: [...calls] };
  },
};
