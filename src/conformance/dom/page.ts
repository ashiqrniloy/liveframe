import { baseCss, designSystemCss, structureCss, surfaceAttributes, themeCss } from "../../css/index.ts";
import { defineSurfaceElement, type SurfaceElement, type SurfaceElementOptions } from "../../dom/element.ts";
import { domBinding } from "../../dom/implement.ts";
import {
  createDomRenderer,
  type DomImplementation,
  type DomNode,
  type DomSurface,
  implement,
} from "../../dom/index.ts";
import {
  compileValidator,
  type Intent,
  type IntentOrigin,
  type Json,
  LiveframeFailure,
  type Result,
  type UiTree,
  validateCatalog,
} from "../../index.ts";
import type { ResourceRequest, SurfaceEvent } from "../../surface/index.ts";
import {
  type ConformancePageApi,
  type DrawCall,
  conformanceFetcher,
  conformanceUploader,
  FILL_ATTRIBUTE,
  type PageSettings,
  prependStructure,
  type Styles,
  type SuiteOptions,
} from "../renderer/page.ts";

export type DomPageOptions = SuiteOptions & {
  implementations: readonly DomImplementation[];
  /** A new element each call, as `mount`'s `fallback` takes it. */
  fallback: () => Element;
  /** Mounts through `<lf-surface>` in shadow mode instead of `mount` in the light DOM. */
  element?: boolean;
  /** Optional extra stylesheets (such as primitive structural CSS), adopted after the base sheet. */
  sheets?: readonly string[];
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new LiveframeFailure(result.errors);
  return result.value;
}

/** Writes each declaration `name:value`, as a server serializer does, so structural cases compare one form. */
function canonicalStyle(style: string): string {
  return style
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .map((declaration) => declaration.replace(/^([^:]+?)\s*:\s*/, "$1:"))
    .join(";");
}

/** The markup with every element's attributes sorted by name and its style declarations written `name:value`. */
function canonical(markup: string): string {
  const template = document.createElement("template");
  template.innerHTML = markup;
  for (const element of template.content.querySelectorAll("*")) {
    const attributes = [...element.attributes]
      .map(({ name, value }) => [name, name === "style" ? canonicalStyle(value) : value] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [name] of attributes) element.removeAttribute(name);
    for (const [name, value] of attributes) element.setAttribute(name, value);
  }
  return template.innerHTML;
}

const sameIdentity = (a: Styles["theme"], b: Styles["theme"]) => a.id === b.id && a.version === b.version;

/**
 * Call from an app-owned test page bundling `/dom` and the app's DOM implementations. It mounts one surface in a
 * `[data-lf-conformance]` container and records intents without dispatching actions.
 */
export function domConformancePage(options: DomPageOptions) {
  const catalog = value(validateCatalog(options.catalog));
  const validator = compileValidator(options);
  let renders = 0;
  let calls: DrawCall[] = [];
  /** Any drawn node's `announce`: every node speaks through the surface's one queue. */
  let announce: DomNode["announce"] | undefined;
  const renderer = createDomRenderer({
    catalog,
    implementations: options.implementations.map((implementation) => {
      const { definition, draw, hooks } = implementation[domBinding];
      return implement(
        definition,
        (node, element) => {
          renders++;
          announce = node.announce;
          calls.push({ kind: definition.kind, domId: node.domId, props: node.props as Readonly<Record<string, Json>> });
          return draw(node, element);
        },
        hooks,
      );
    }),
  });
  const registry = Object.fromEntries(
    options.designSystems.map((system) => [`${system.id}@${system.version}`, system]),
  );
  const structure = value(structureCss(catalog));
  const sheets = [
    value(baseCss(catalog)),
    ...(options.element && structure ? [structure] : []),
    ...(options.sheets ?? []),
    ...options.themes.map((theme) => value(themeCss(theme, catalog))),
    ...options.designSystems.map((system) => value(designSystemCss(system, { catalog, registry }))),
  ];
  let host: SurfaceElement | undefined;
  let container: Element;
  if (options.element) {
    defineSurfaceElement(renderer);
    host = document.createElement("lf-surface") as SurfaceElement;
    host.setAttribute("data-lf-conformance", "");
    container = host;
  } else {
    const sheet = document.createElement("style");
    sheet.textContent = sheets.join("\n");
    document.head.append(sheet);
    prependStructure(structure);
    container = document.createElement("div");
    container.setAttribute("data-lf-conformance", "");
    document.body.append(container);
  }

  let surface: DomSurface | undefined;
  let mounted = false;
  let tree: unknown;
  let styles: Styles;
  let invalid: "fallback" | "keep-last" = "fallback";
  const recorded: { intent: Intent; origin: IntentOrigin }[] = [];
  const navigated: { to: string; origin: IntentOrigin }[] = [];
  let events: SurfaceEvent[] = [];
  let settings: PageSettings = {};
  let held: (() => void)[] = [];
  let requested: ResourceRequest[] = [];
  let saved: { next: Record<string, Json>; nodeId: string }[] = [];
  const onViewState = (next: Readonly<Record<string, Json>>, { nodeId }: { readonly nodeId: string }) => {
    saved.push({ next: { ...next }, nodeId });
  };
  const asked: string[] = [];
  const uploader = conformanceUploader(() => settings, asked);
  const approve = async () => true;
  const fetcher = conformanceFetcher(
    () => settings,
    () => requested,
  );
  function accept(input: unknown, nextStyles: Styles) {
    // Malformed arrivals go to the surface's validator; non-tree commands never mount.
    if (
      !input ||
      typeof input !== "object" ||
      !("format" in input) ||
      input.format !== "liveframe/1" ||
      !("catalogId" in input) ||
      typeof input.catalogId !== "string" ||
      !("surfaceId" in input) ||
      typeof input.surfaceId !== "string" ||
      !("revision" in input) ||
      !Number.isSafeInteger(input.revision) ||
      !("root" in input) ||
      typeof input.root !== "object" ||
      input.root === null
    )
      throw new TypeError("Expected a UI tree");
    if (
      !options.themes.some((theme) => sameIdentity(theme, nextStyles?.theme ?? { id: "", version: "" })) ||
      !options.designSystems.some((system) => sameIdentity(system, nextStyles?.designSystem ?? { id: "", version: "" }))
    )
      throw new TypeError("Unknown theme or design system");
    tree = input;
    styles = nextStyles;
  }
  function mountOptions(): SurfaceElementOptions {
    return {
      validator,
      theme: styles.theme,
      designSystem: styles.designSystem,
      ...(host ? { themes: options.themes, designSystems: options.designSystems, sheets } : {}),
      fallback: options.fallback,
      invalid,
      // The structural cases read one marker per slot node (spec §13).
      fill: ({ name }) => {
        const marker = document.createElement("span");
        marker.setAttribute(FILL_ATTRIBUTE, name);
        return marker;
      },
      onIntent: (intent, origin) => {
        recorded.push({ intent, origin });
        if (settings.hold) return new Promise<void>((resolve) => held.push(resolve));
      },
      onNavigate: (to, origin) => {
        navigated.push({ to, origin });
      },
      ...(settings.confirm ? { confirm: approve } : {}),
      ...(settings.pages ? { resources: fetcher } : {}),
      ...(settings.viewState ? { viewState: settings.viewState } : {}),
      ...(settings.uploads ? { uploads: uploader } : {}),
      onViewState,
      onEvent: (event) => {
        events.push(event);
      },
    };
  }
  function fresh(): void {
    if (host) {
      host.remove();
      host.removeAttribute("theme");
      host.removeAttribute("design-system");
      host.options = mountOptions();
      document.body.append(host);
      mounted = true;
      return;
    }
    surface?.dispose();
    surface = renderer.mount(container, mountOptions());
    mounted = true;
  }
  /** Applies the current styles to the mounted surface: a changed scope runs the switching sequence. */
  function restyle(before: Styles | undefined) {
    if (before && sameIdentity(before.theme, styles.theme) && sameIdentity(before.designSystem, styles.designSystem))
      return;
    if (host) {
      host.setAttribute("theme", `${styles.theme.id}@${styles.theme.version}`);
      host.setAttribute("design-system", `${styles.designSystem.id}@${styles.designSystem.version}`);
    } else {
      surface?.set({ theme: styles.theme, designSystem: styles.designSystem });
    }
  }
  const api = {
    mount(input: unknown, nextStyles: Styles, mode: "fallback" | "keep-last" = "fallback") {
      const before = mounted ? styles : undefined;
      accept(input, nextStyles);
      if (!mounted) {
        invalid = mode;
        fresh();
      } else {
        restyle(before);
        if (mode !== invalid) {
          invalid = mode;
          if (host?.options) host.options = { ...host.options, invalid };
          else surface?.set({ invalid });
        }
      }
      if (host) host.tree = tree;
      else surface?.update(tree);
    },
    switch(nextStyles: Styles) {
      const before = styles;
      accept(tree, nextStyles);
      if (mounted) restyle(before);
    },
    configure(next: PageSettings) {
      // `confirm` is a mount option: the next mount starts a fresh surface that reads it.
      settings = { ...next };
      requested = [];
      saved = [];
      asked.length = 0;
      if (host) host.remove();
      else {
        surface?.dispose();
        surface = undefined;
      }
      mounted = false;
    },
    requests: () => structuredClone(requested),
    views: () => structuredClone(saved),
    uploads: () => [...asked],
    release() {
      const pending = held;
      held = [];
      for (const resolve of pending) resolve();
    },
    structure(input: unknown, nextStyles: Styles) {
      accept(input, nextStyles);
      invalid = "fallback";
      calls = [];
      events = [];
      fresh();
      if (host) host.tree = input;
      else surface?.update(input);
      // The live regions are the library's, drawn at mount for every surface; the structure is the tree's.
      const source = host?.shadowRoot ?? container;
      const drawn = document.createElement("div");
      for (const child of source.children) drawn.append(child.cloneNode(true));
      for (const region of drawn.querySelectorAll("[data-lf-live]")) region.remove();
      return { html: canonical(drawn.innerHTML), calls: structuredClone(calls), events: structuredClone(events) };
    },
    fallbackMarkup(canonicalForm = false) {
      const markup = options.fallback().outerHTML;
      return canonicalForm ? canonical(markup) : markup;
    },
    fallbackSurface(input: unknown, nextStyles: Styles) {
      const scope = surfaceAttributes({
        ...nextStyles,
        tree: { ...(input as UiTree), root: { id: "root", kind: "fallback", props: {} } },
      });
      const parts = [document.createElement("div"), document.createElement("div")] as const;
      for (const part of parts)
        for (const [name, value] of Object.entries(scope)) part.setAttribute(name, String(value));
      parts[0].setAttribute("tabindex", "-1");
      parts[0].append(options.fallback());
      parts[1].setAttribute("data-lf-portal", "");
      return canonical(parts.map((part) => part.outerHTML).join(""));
    },
    intents: () => structuredClone(recorded.map(({ intent }) => intent)),
    emissions: () => structuredClone(recorded),
    navigations: () => structuredClone(navigated),
    /** What the surface reported to `onEvent`, such as `focus-missed`. */
    events: () => structuredClone(events),
    renders: () => renders,
    announce(message: string, priority?: "polite" | "assertive") {
      announce?.(message, priority ? { priority } : undefined);
    },
  };
  window.liveframeConformance = api satisfies ConformancePageApi;
  return api;
}
