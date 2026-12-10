import { type ReactNode, Suspense } from "react";
import { renderToReadableStream, renderToString } from "react-dom/server";
import { surfaceAttributes } from "../../css/index.ts";
import { type CompileValidatorOptions, compileValidator, type Json, validateCatalog } from "../../index.ts";
import { binding } from "../../react/implement.ts";
import { createRenderer, type Implementation, type ImplementationProps, implement } from "../../react/index.ts";
import type { ResourceFetcher, SurfaceEvent } from "../../surface/index.ts";
import { type ConformanceCase, check } from "../case.ts";
import { type DrawCall, FILL_ATTRIBUTE } from "../renderer/page.ts";
import { type StructureRenderer, structureCases, structureSuiteCases } from "../renderer/structure.ts";

type Identity = { readonly id: string; readonly version: string };

/**
 * The app's bindings, each recording its call for `take()`, so a case sees what was drawn without reading React
 * internals. The wrappers keep the app's portal declaration.
 */
export function recording(implementations: readonly Implementation[]) {
  let calls: DrawCall[] = [];
  const recorded = implementations.map((implementation) => {
    const { definition, Component, portal } = implementation[binding];
    // biome-ignore lint/correctness/noComponentHookFactories: One wrapper per binding, created once before rendering.
    const Recorded = (props: ImplementationProps & { readonly portal?: HTMLElement | undefined }) => {
      calls.push({ kind: definition.kind, domId: props.domId, props: props.props as Readonly<Record<string, Json>> });
      return <Component {...props} />;
    };
    return portal ? implement(definition, Recorded, { portal: true }) : implement(definition, Recorded);
  });
  return {
    implementations: recorded,
    /** The calls since the last `take()`. */
    take() {
      const taken = calls;
      calls = [];
      return taken;
    },
  };
}

/**
 * Streams `element` with `renderToReadableStream` and resolves the whole markup once every boundary is ready, as a
 * server sending from `allReady` writes it. An error inside a boundary rejects. The readable form needs no host API,
 * so this subpath stays loadable by the browser page that imports it.
 */
export async function streamToString(element: ReactNode): Promise<string> {
  const failures: unknown[] = [];
  const stream = await renderToReadableStream(element, { onError: (error) => void failures.push(error) });
  await stream.allReady;
  if (failures.length) throw failures[0];
  return new Response(stream).text();
}

/** Server examples must expose all their nodes; exercise deferred content in browser fixtures. */
export function rendererSuite(
  options: CompileValidatorOptions & {
    readonly implementations: readonly Implementation[];
    readonly themes: readonly Identity[];
    readonly designSystems: readonly Identity[];
    readonly examples: readonly unknown[];
    readonly fallback: ReactNode;
  },
): ConformanceCase[] {
  const { catalog, capabilities, manifest, implementations, fallback } = options;
  const recorder = recording(implementations);
  const open = async () => {
    const installed = validateCatalog(catalog);
    const validator = compileValidator({ catalog: installed.ok ? installed.value : catalog, capabilities, manifest });
    const { Surface } = createRenderer({ catalog, implementations: recorder.implementations });
    const renderer: StructureRenderer = {
      async render(tree, theme, designSystem, observe) {
        recorder.take();
        const events: SurfaceEvent[] = [];
        const html = renderToString(
          <Surface
            tree={tree}
            validator={validator}
            theme={theme}
            designSystem={designSystem}
            fallback={fallback}
            onIntent={() => {}}
            fill={({ name }) => <span {...{ [FILL_ATTRIBUTE]: name }} />}
            {...(observe ? { onEvent: (event: SurfaceEvent) => void events.push(event) } : {})}
          />,
        );
        return { html, calls: recorder.take(), events };
      },
      async fallbackSurface(tree, theme, designSystem) {
        const { class: className, ...scope } = surfaceAttributes({
          theme,
          designSystem,
          tree: { ...tree, root: { id: "root", kind: "fallback", props: {} } },
        });
        return renderToString(
          <>
            <div {...scope} className={className} tabIndex={-1}>
              {fallback}
            </div>
            <div {...scope} className={className} data-lf-portal="" />
          </>,
        );
      },
      async fallbackMarkup() {
        return renderToString(<>{fallback}</>);
      },
    };
    return { renderer, close: async () => {} };
  };
  return structureSuiteCases(
    {
      async registry_check_passes() {
        createRenderer({ catalog, implementations });
      },
      ...structureCases(options, open),
      // React only: the same surface streamed inside a Suspense boundary, as a streaming server sends it.
      surface_streams_inside_suspense_with_the_same_markup: () => streamsLikeAString(options),
      server_render_fetches_nothing: () => fetchesNothing(options),
    },
    "Server rendering failed",
  );
}

const streamRule = "surface_streams_inside_suspense_with_the_same_markup";
const fetchRule = "server_render_fetches_nothing";

/**
 * Server rendering fetches no page (spec §11): a handle-backed primitive reads in an effect, which the server never
 * runs, and draws its empty or loading state. Each example renders with a fetcher that must never be asked.
 */
async function fetchesNothing(options: Parameters<typeof rendererSuite>[0]): Promise<void> {
  const { catalog, capabilities, manifest, implementations, fallback } = options;
  check(options.examples.length && options.themes.length && options.designSystems.length, fetchRule, "§11", [
    "Supply at least one example, theme and design system",
  ]);
  const installed = validateCatalog(catalog);
  check(installed.ok, fetchRule, "§11", installed.ok ? [] : installed.errors);
  const validator = compileValidator({ catalog: installed.value, capabilities, manifest });
  const { Surface } = createRenderer({ catalog, implementations });
  const asked: string[] = [];
  const resources: ResourceFetcher = async (request) => {
    asked.push(request.handle.of);
    return { rows: [] };
  };
  for (const example of options.examples) {
    const checked = validator.validateTree(example);
    check(checked.ok, fetchRule, "§11", checked.ok ? [] : checked.errors);
    for (const theme of options.themes)
      for (const designSystem of options.designSystems)
        renderToString(
          <Surface
            tree={checked.value}
            validator={validator}
            theme={theme}
            designSystem={designSystem}
            fallback={fallback}
            onIntent={() => {}}
            resources={resources}
          />,
        );
  }
  check(!asked.length, fetchRule, "§11", [`Server rendering asked the fetcher for ${asked.join(", ")}`]);
}

/** Each example, valid and made invalid, under every theme and design system, streamed and rendered to a string. */
async function streamsLikeAString(options: Parameters<typeof rendererSuite>[0]): Promise<void> {
  const { catalog, capabilities, manifest, implementations, fallback } = options;
  check(options.examples.length && options.themes.length && options.designSystems.length, streamRule, "§11", [
    "Supply at least one example, theme and design system",
  ]);
  const installed = validateCatalog(catalog);
  check(installed.ok, streamRule, "§11", installed.ok ? [] : installed.errors);
  const validator = compileValidator({ catalog: installed.value, capabilities, manifest });
  // Its own recorder: the stream is awaited, and other cases may draw meanwhile.
  const streaming = recording(implementations);
  const { Surface } = createRenderer({ catalog, implementations: streaming.implementations });
  let unknownKind = "conformanceUnknownKind";
  while (installed.value.definitions.some((d) => d.kind === unknownKind)) unknownKind += "X";
  for (const example of options.examples) {
    const checked = validator.validateTree(example);
    check(checked.ok, streamRule, "§11", checked.ok ? [] : checked.errors);
    const tree = checked.value;
    // Law 2 on the server: an invalid tree streamed inside a boundary draws the fallback and no node.
    const invalid = { ...tree, root: { ...tree.root, kind: unknownKind } };
    for (const theme of options.themes)
      for (const designSystem of options.designSystems)
        for (const input of [tree, invalid])
          await compare(
            streaming,
            <Surface
              tree={input}
              validator={validator}
              theme={theme}
              designSystem={designSystem}
              fallback={fallback}
              onIntent={() => {}}
            />,
            `${tree.surfaceId}${input === invalid ? " (invalid)" : ""}, ${theme.id}@${theme.version}, ${designSystem.id}@${designSystem.version}`,
            input === invalid,
          );
  }
}

/**
 * The surface streamed inside a boundary is the markup renderToString gives for it, and draws the same nodes, each
 * once. Both hoist resources, such as an image preload, ahead of the boundary.
 */
async function compare(streaming: ReturnType<typeof recording>, surface: ReactNode, label: string, invalid: boolean) {
  const boundary = <Suspense fallback={null}>{surface}</Suspense>;
  streaming.take();
  const html = renderToString(boundary);
  const drawn = streaming.take();
  const streamed = await streamToString(boundary);
  const calls = streaming.take();
  check(streamed === html, streamRule, "§11", [
    `${label}: streamed markup differs from renderToString's`,
    streamed,
    html,
  ]);
  const ids = (list: readonly DrawCall[]) => list.map((call) => `${call.kind} ${call.domId}`).join(", ");
  check(ids(calls) === ids(drawn) && !(invalid && calls.length), streamRule, "§11", [
    `${label}: streaming drew [${ids(calls)}]; renderToString drew [${ids(drawn)}]`,
  ]);
}
