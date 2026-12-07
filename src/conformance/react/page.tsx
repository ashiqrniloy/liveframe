import { Profiler, type ReactNode, Suspense, useEffect, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { baseCss, designSystemCss, themeCss } from "../../css/index.ts";
import {
  compileValidator,
  type Intent,
  type IntentOrigin,
  type Json,
  LiveframeFailure,
  type Result,
  validateCatalog,
} from "../../index.ts";
import { binding } from "../../react/implement.ts";
import { createRenderer, type Implementation, type ImplementationProps, implement } from "../../react/index.ts";
import type { ResourceFetcher, ResourceRequest, SurfaceEvent } from "../../surface/index.ts";
import {
  type ConformancePageApi,
  conformanceUploader,
  FETCHER_SECRET,
  type PageSettings,
  type Styles,
  type SuiteOptions,
} from "../renderer/page.ts";

export type { Styles };
export type PageOptions = SuiteOptions & {
  implementations: readonly Implementation[];
  fallback: ReactNode;
};
function value<T>(result: Result<T>): T {
  if (!result.ok) throw new LiveframeFailure(result.errors);
  return result.value;
}

function Mounted({ children, ready }: { children: ReactNode; ready?: () => void }) {
  useEffect(() => {
    ready?.();
  }, [ready]);
  return children;
}

/** Call from an app-owned test page using development/profiling React. No actions are dispatched. */
export function conformancePage(options: PageOptions) {
  const catalog = value(validateCatalog(options.catalog));
  const validator = compileValidator(options);
  let renders = 0;
  // The committed draws of each node's binding, by `domId`, since the last mount or hydration. Unlike `renders`,
  // they leave out updates inside the implementation and renders React discards, such as a restarted hydration.
  let draws: Record<string, number> = {};
  let profiled = false;
  /** Any drawn node's `announce`: every node speaks through the surface's one queue. */
  let announce: ImplementationProps["announce"] | undefined;
  const { Surface } = createRenderer({
    catalog,
    implementations: options.implementations.map((implementation) => {
      const { definition, Component, portal } = implementation[binding];
      // biome-ignore lint/correctness/noComponentHookFactories: One wrapper per binding, created once before mounting.
      const Counted = (props: ImplementationProps & { readonly portal?: HTMLElement | undefined }) => {
        renders++;
        announce = props.announce;
        // No dependency list: it runs on every commit of this binding's draw.
        useLayoutEffect(() => {
          draws[props.domId] = (draws[props.domId] ?? 0) + 1;
        });
        return (
          <Profiler
            id={definition.kind}
            onRender={(_id, phase) => {
              profiled = true;
              // Include local/context updates below the binding wrapper.
              if (phase !== "mount") renders++;
            }}
          >
            <Component {...props} />
          </Profiler>
        );
      };
      // The wrapper keeps the app's portal declaration, so it draws again after hydration only where the app's does.
      return portal ? implement(definition, Counted, { portal: true }) : implement(definition, Counted);
    }),
  });
  const registry = Object.fromEntries(
    options.designSystems.map((system) => [`${system.id}@${system.version}`, system]),
  );
  const sheets = [
    value(baseCss(catalog)),
    ...options.themes.map((theme) => value(themeCss(theme, catalog))),
    ...options.designSystems.map((system) => value(designSystemCss(system, { catalog, registry }))),
  ];
  const sheet = document.createElement("style");
  sheet.textContent = sheets.join("\n");
  document.head.append(sheet);
  const container = document.createElement("div");
  container.setAttribute("data-lf-conformance", "");
  document.body.append(container);
  let root: Root | undefined;
  let tree: unknown;
  let styles: Styles;
  let invalid: "fallback" | "keep-last" = "fallback";
  let recorded: { intent: Intent; origin: IntentOrigin }[] = [];
  let navigated: { to: string; origin: IntentOrigin }[] = [];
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
  const fetcher: ResourceFetcher = async (request) => {
    requested.push(request);
    const { pages } = settings;
    if (!pages || "fail" in pages) throw new Error(FETCHER_SECRET);
    return structuredClone(pages.answer) as never;
  };
  const onIntent = (intent: Intent, origin: IntentOrigin) => {
    recorded.push({ intent, origin });
    if (settings.hold) return new Promise<void>((resolve) => held.push(resolve));
  };
  const onNavigate = (to: string, origin: IntentOrigin) => {
    navigated.push({ to, origin });
  };
  const onEvent = (event: SurfaceEvent) => {
    events.push(event);
  };
  function accept(input: unknown, nextStyles: Styles) {
    // Malformed arrivals go to Surface's validator; non-tree commands never mount.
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
      !options.themes.some(
        (theme) => theme.id === nextStyles?.theme?.id && theme.version === nextStyles.theme.version,
      ) ||
      !options.designSystems.some(
        (system) => system.id === nextStyles?.designSystem?.id && system.version === nextStyles.designSystem.version,
      )
    )
      throw new TypeError("Unknown theme or design system");
    tree = input;
    styles = nextStyles;
  }
  const surface = () => (
    <Surface
      tree={tree}
      validator={validator}
      {...styles}
      fallback={options.fallback}
      onIntent={onIntent}
      onNavigate={onNavigate}
      {...(settings.confirm ? { confirm: approve } : {})}
      {...(settings.pages ? { resources: fetcher } : {})}
      {...(settings.viewState ? { viewState: settings.viewState } : {})}
      {...(settings.uploads ? { uploads: uploader } : {})}
      onViewState={onViewState}
      onEvent={onEvent}
      invalid={invalid}
    />
  );
  const draw = () => {
    root ??= createRoot(container);
    flushSync(() => root?.render(<Mounted>{surface()}</Mounted>));
  };
  const api = {
    mount(input: unknown, nextStyles: Styles, mode: "fallback" | "keep-last" = "fallback") {
      accept(input, nextStyles);
      draws = {};
      invalid = mode;
      draw();
    },
    async hydrate(markup: string, input: unknown, nextStyles: Styles, suspense = false) {
      accept(input, nextStyles);
      if (root) flushSync(() => root?.unmount());
      recorded = [];
      navigated = [];
      events = [];
      draws = {};
      container.innerHTML = markup;
      const nodes = [...container.querySelectorAll("*")];
      const errors: string[] = [];
      await new Promise<void>((resolve, reject) => {
        const mounted = <Mounted ready={resolve}>{surface()}</Mounted>;
        root = hydrateRoot(container, suspense ? <Suspense fallback={null}>{mounted}</Suspense> : mounted, {
          onRecoverableError: (error) => errors.push(String(error)),
          onCaughtError: (error) => errors.push(String(error)),
          onUncaughtError: reject,
        });
      });
      return { errors, retained: nodes.every((node) => container.contains(node)) };
    },
    switch(nextStyles: Styles) {
      accept(tree, nextStyles);
      draw();
    },
    configure(next: PageSettings) {
      settings = { ...next };
      requested = [];
      saved = [];
      asked.length = 0;
    },
    requests: () => structuredClone(requested),
    views: () => structuredClone(saved),
    uploads: () => [...asked],
    release() {
      const pending = held;
      held = [];
      for (const resolve of pending) resolve();
    },
    intents: () => structuredClone(recorded.map(({ intent }) => intent)),
    emissions: () => structuredClone(recorded),
    navigations: () => structuredClone(navigated),
    /** What the surface reported to `onEvent`, such as `focus-missed`. */
    events: () => structuredClone(events),
    draws: () => ({ ...draws }),
    announce(message: string, priority?: "polite" | "assertive") {
      announce?.(message, priority ? { priority } : undefined);
    },
    renders() {
      if (renders && !profiled)
        throw new Error("Conformance render counts require a development or profiling React build");
      return renders;
    },
  };
  window.liveframeConformance = api satisfies ConformancePageApi;
  return api;
}
