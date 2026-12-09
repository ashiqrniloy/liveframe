// Browser half of `dom-element-browser.test.ts`: bundles `/dom/element` and exposes helpers so Playwright can drive
// registration, pre-upgrade properties, attribute switching, disconnect/move, fallback, shortcuts and shadow isolation.
import { baseCss, designSystemCss, themeCss } from "../../css/index.ts";
import {
  defineSurfaceElement,
  RendererError,
  type SurfaceElement,
  type SurfaceElementOptions,
} from "../../dom/element.ts";
import { createDomRenderer, implement, place } from "../../dom/index.ts";
import {
  bool,
  type Catalog,
  compileValidator,
  type Intent,
  type IntentOrigin,
  obj,
  type Result,
  type UiTree,
  validateDesignSystem,
  validateTheme,
} from "../../index.ts";
import capabilities from "./proof/capabilities.json" with { type: "json" };
import rawCatalog from "./proof/catalog.json" with { type: "json" };
import certifiedSystemRaw from "./proof/certified.design-system.json" with { type: "json" };
import certifiedThemeRaw from "./proof/certified.theme.json" with { type: "json" };
import rawManifest from "./proof/agent-home.manifest.json" with { type: "json" };
import rackSystemRaw from "./proof/rack.design-system.json" with { type: "json" };
import rackThemeRaw from "./proof/rack.theme.json" with { type: "json" };

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = rawCatalog as Catalog;
const manifest = {
  ...rawManifest,
  local: obj({ open: bool() }),
  initialLocal: { open: false },
};
const validator = compileValidator({ catalog, capabilities, manifest });
const certifiedTheme = valid(validateTheme(certifiedThemeRaw, catalog.vocabulary));
const rackTheme = valid(validateTheme(rackThemeRaw, catalog.vocabulary));
const certifiedSystem = valid(validateDesignSystem(certifiedSystemRaw, { catalog, registry: {} }));
const rackSystem = valid(validateDesignSystem(rackSystemRaw, { catalog, registry: {} }));
const themes = [certifiedTheme, rackTheme] as const;
const designSystems = [certifiedSystem, rackSystem] as const;
const sheets = [
  valid(baseCss(catalog)),
  ...themes.map((theme) => valid(themeCss(theme, catalog))),
  ...designSystems.map((system) => valid(designSystemCss(system, { catalog, registry: {} }))),
];

let draws = 0;
let disposes = 0;
const intents: { intent: Intent; origin: IntentOrigin }[] = [];

const implementations = catalog.definitions.map((definition) => {
  if (definition.kind === "button")
    return implement(
      definition,
      (node, element) => {
        draws++;
        const el = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
        if (!element) {
          el.type = "button";
          el.addEventListener("click", () => node.emit("onPress"));
        }
        el.id = node.domId;
        el.className = node.slot("root");
        el.textContent = String(node.props.label ?? "");
        el.disabled = node.props.disabled === true;
        return el;
      },
      { dispose: () => void disposes++ },
    );
  if (definition.kind === "text")
    return implement(
      definition,
      (node, element) => {
        draws++;
        const el = element ?? document.createElement("p");
        el.id = node.domId;
        el.className = node.slot("root");
        el.textContent = String(node.props.text ?? "");
        return el;
      },
      { dispose: () => void disposes++ },
    );
  return implement(
    definition,
    (node, element) => {
      draws++;
      const el = element ?? document.createElement("div");
      el.id = node.domId;
      el.className = node.slot("root");
      place(el, node.children);
      return el;
    },
    { dispose: () => void disposes++ },
  );
});

const renderer = createDomRenderer({ catalog, implementations });

const sampleTree: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "element-test",
  revision: 1,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/title", kind: "text", props: { text: "Hello element" } },
      {
        id: "root/save",
        kind: "button",
        props: { label: "Save" },
        events: { onPress: { type: "setState", key: "reason", value: "saved" } },
        keys: { "mod+s": { event: "onPress", label: "Save" } },
      },
      {
        id: "root/toggle",
        kind: "button",
        props: { label: "Toggle" },
        events: { onPress: { type: "setLocal", key: "open", value: true } },
      },
      {
        id: "root/secret",
        kind: "button",
        props: { label: "Secret" },
        when: { $path: "local.open" },
        events: { onPress: { type: "setState", key: "reason", value: "secret" } },
        keys: { "mod+k": { event: "onPress", label: "Secret" } },
      },
    ],
  },
};

function makeOptions(extra: Partial<SurfaceElementOptions> = {}): SurfaceElementOptions {
  return {
    validator,
    theme: certifiedTheme,
    designSystem: certifiedSystem,
    themes,
    designSystems,
    sheets,
    onIntent: (intent, origin) => {
      intents.push({ intent, origin });
    },
    fallback: () => Object.assign(document.createElement("p"), { textContent: "Element fallback" }),
    ...extra,
  };
}

declare global {
  interface Window {
    elementTest: {
      isRegistered(tag?: string): boolean;
      define(
        tag?: string,
        isolation?: "shadow" | "none",
      ): { ok: true } | { ok: false; name: string; kind: string; pointer: string };
      create(tag?: string): SurfaceElement;
      options: typeof makeOptions;
      tree: UiTree;
      counts(): { draws: number; disposes: number };
      intents(): { intent: Intent; origin: IntentOrigin }[];
      clearIntents(): void;
      mountElement(opts?: {
        tag?: string;
        preUpgrade?: boolean;
        beforeConnect?: boolean;
        attrs?: Record<string, string>;
        tree?: unknown;
        options?: Partial<SurfaceElementOptions>;
      }): SurfaceElement;
    };
  }
}

window.elementTest = {
  isRegistered: (tag = "lf-surface") => customElements.get(tag) !== undefined,
  define(tag, isolation) {
    try {
      defineSurfaceElement(renderer, { ...(tag ? { tag } : {}), ...(isolation ? { isolation } : {}) });
      return { ok: true };
    } catch (error) {
      if (error instanceof RendererError) {
        const first = error.errors[0];
        return { ok: false, name: error.name, kind: first?.kind ?? "", pointer: first?.pointer ?? "" };
      }
      throw error;
    }
  },
  create: (tag = "lf-surface") => document.createElement(tag) as SurfaceElement,
  options: makeOptions,
  tree: sampleTree,
  counts: () => ({ draws, disposes }),
  intents: () => structuredClone(intents),
  clearIntents: () => {
    intents.length = 0;
  },
  mountElement({
    tag = "lf-surface",
    preUpgrade = false,
    beforeConnect = true,
    attrs = {},
    tree = sampleTree,
    options,
  } = {}) {
    if (!preUpgrade && !customElements.get(tag)) defineSurfaceElement(renderer, { tag });
    const el = document.createElement(tag) as SurfaceElement;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (beforeConnect) {
      el.options = makeOptions(options);
      el.tree = tree;
    }
    document.body.append(el);
    if (preUpgrade && !customElements.get(tag)) defineSurfaceElement(renderer, { tag });
    if (!beforeConnect) {
      el.options = makeOptions(options);
      el.tree = tree;
    }
    return el;
  },
};
