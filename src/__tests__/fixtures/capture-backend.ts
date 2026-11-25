import type {
  CaptureAxes,
  CaptureBackend,
  CaptureMedia,
  CaptureOpenOptions,
  CellLayout,
} from "../../preview/capture/index.ts";

export function fakeCapture(
  axes: CaptureAxes = {
    scenarios: ["ready", "empty"],
    widths: [360, 768],
    themes: ["light"],
    designSystems: ["plain"],
  },
  snapshot: string | null = '- text "Hello"',
  layout?: (width: number) => CellLayout | null,
) {
  const opened: string[] = [];
  const openOptions: (CaptureOpenOptions | undefined)[] = [];
  const waited: string[] = [];
  const emulated: CaptureMedia[] = [];
  const closed: string[] = [];
  let shots = 0;
  let backendClosed = 0;
  const backend: CaptureBackend<number> = {
    async open(url, options) {
      opened.push(url);
      openOptions.push(options);
      const scenario = axes.controlled
        ? axes.shown!
        : (new URL(url).searchParams.get(axes.urlKey ? `${axes.urlKey}.scenario` : "scenario") ?? axes.scenarios[0]!);
      return {
        async waitReady(selector) {
          waited.push(selector);
        },
        async emulate(media: CaptureMedia) {
          emulated.push(media);
        },
        async axes() {
          return axes;
        },
        async cells() {
          return axes.widths.flatMap((width) =>
            axes.themes.flatMap((theme) =>
              axes.designSystems.map((designSystem) => ({
                handle: width,
                scenario,
                width,
                theme,
                designSystem,
                errors: [],
              })),
            ),
          );
        },
        async screenshot() {
          shots++;
          return new Uint8Array([137, 80, 78, 71]);
        },
        async ariaSnapshot() {
          return snapshot;
        },
        ...(layout && { layout: async (width: number) => layout(width) }),
        async close() {
          closed.push(url);
        },
      };
    },
    async close() {
      backendClosed++;
    },
  };
  return {
    backend,
    opened,
    openOptions,
    waited,
    emulated,
    closed,
    get shots() {
      return shots;
    },
    get backendClosed() {
      return backendClosed;
    },
  };
}
