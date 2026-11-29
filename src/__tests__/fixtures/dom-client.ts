// Browser half of `dom-browser.test.ts`: mounts `/dom` surfaces over the proof catalog's generic DOM fixture.
import { createDomRenderer, type DomSurface, type MountOptions } from "../../dom/index.ts";
import type { PatchOp } from "../../formats/tree-patch.ts";
import {
  applyPatch,
  type Catalog,
  compileValidator,
  type IntentOrigin,
  type Json,
  type UiNode,
  type UiTree,
  validatePatched,
} from "../../index.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import { domImplementations } from "./dom-renderer.ts";
import manifest from "./proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./proof/capabilities.json" with { type: "json" };
import rawCatalog from "./proof/catalog.json" with { type: "json" };

const catalog = rawCatalog as Catalog;
const validator = compileValidator({ catalog, capabilities, manifest });
const confirming = compileValidator({
  catalog,
  manifest,
  capabilities: {
    ...capabilities,
    actions: {
      ...capabilities.actions,
      "tasks.escalate": { ...capabilities.actions["tasks.escalate"], confirm: true },
    },
  },
});
const draws: string[] = [];
const emitters = new Map<string, (event: string, value?: Json) => Promise<void> | undefined>();
const origins: IntentOrigin[] = [];
const throwing = new Set<string>();
const events: SurfaceEvent[] = [];
const { mount } = createDomRenderer({
  catalog,
  implementations: domImplementations(catalog, emitters, draws, throwing),
});
const identity = { id: "certified", version: "1.0.0" };
/** The tree the surface last accepted through `update` or `patch`. */
let shown: UiTree | undefined;

function tree(revision: number, rows: readonly (readonly [string, string])[], surfaceId = "s"): UiTree {
  const children: UiNode[] = rows.map(([id, text]) => ({ id: `root/${id}`, kind: "text", props: { text } }));
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId,
    revision,
    root: { id: "root", kind: "stack", props: {}, children },
  };
}

declare global {
  interface Window {
    domTest: {
      container: HTMLElement;
      surface: DomSurface;
      draws: string[];
      /** Node ids whose implementation throws while they are listed. */
      throwing: Set<string>;
      events: SurfaceEvent[];
      /** The origins the default `onIntent` received. */
      origins: IntentOrigin[];
      /** A validator whose `tasks.escalate` is confirm-required. */
      confirming: typeof validator;
      emit(id: string, event: string, value?: Json): Promise<void> | undefined;
      mount(options?: Partial<MountOptions>): void;
      update(revision: number, rows: readonly (readonly [string, string])[], surfaceId?: string): boolean;
      updateRaw(input: unknown): boolean;
      /**
       * Patches the tree last accepted: `validatePatched` first, and when it rejects the patch, the applied tree,
       * which the surface validates whole (the client transport's path).
       */
      patch(ops: readonly PatchOp[]): { patched: boolean; drawn: boolean };
      element(id: string): HTMLElement | null;
    };
    ready: boolean;
  }
}

window.domTest = {
  container: document.createElement("main"),
  surface: undefined as never,
  draws,
  throwing,
  events,
  origins,
  confirming,
  emit(id, event, value) {
    return emitters.get(id)?.(event, value);
  },
  mount(options = {}) {
    this.surface?.dispose();
    this.container.replaceChildren();
    document.body.append(this.container);
    draws.length = 0;
    events.length = 0;
    origins.length = 0;
    emitters.clear();
    throwing.clear();
    this.surface = mount(this.container, {
      validator,
      theme: identity,
      designSystem: identity,
      onIntent: (_intent, origin) => {
        origins.push(origin);
      },
      fallback: () => Object.assign(document.createElement("p"), { className: "fallback", textContent: "Unavailable" }),
      onEvent: (event) => {
        events.push(event);
      },
      ...options,
    });
  },
  update(revision, rows, surfaceId) {
    const next = tree(revision, rows, surfaceId);
    const drawn = this.surface.update(next).ok;
    if (drawn) shown = next;
    return drawn;
  },
  patch(ops) {
    const base = shown as UiTree;
    const patch = {
      format: "liveframe/tree-patch/1",
      catalogId: base.catalogId,
      surfaceId: base.surfaceId,
      base: base.revision,
      revision: base.revision + 1,
      ops,
    };
    const next = validatePatched(base, patch, validator);
    const applied = applyPatch(base, patch);
    const input = next.ok ? next.value : applied.ok ? applied.value : undefined;
    const drawn = this.surface.update(input).ok;
    if (drawn) shown = input as UiTree;
    return { patched: next.ok, drawn };
  },
  updateRaw(input) {
    return this.surface.update(input).ok;
  },
  element(id) {
    return this.container.querySelector<HTMLElement>(`[data-lf-node="${id}"]`);
  },
};
window.ready = true;
