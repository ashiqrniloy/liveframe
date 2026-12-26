// What the renderer conformance cases share across adapters: the options every suite takes and the page API the
// app-owned browser page exposes. `/conformance/react` and `/conformance/dom` differ only in how they mount.
import type { CompileValidatorOptions, DesignSystem, Intent, IntentOrigin, Json, Theme } from "../../index.ts";
import type { ResourceFetcher, ResourceRequest, SurfaceEvent } from "../../surface/index.ts";

export type Styles = { theme: { id: string; version: string }; designSystem: { id: string; version: string } };

/** What every renderer suite reads: the catalog, the validator inputs, and the themes and design systems. */
export type SuiteOptions = CompileValidatorOptions & {
  themes: readonly Theme[];
  designSystems: readonly DesignSystem[];
};

/** One implementation call a page recorded: the node it drew and the props it drew with. */
export type DrawCall = {
  readonly kind: string;
  readonly domId: string;
  readonly props: Readonly<Record<string, Json>>;
};

/** What a fresh mount of one tree drew, for the structural cases. */
/** The attribute of the element the structural renderer's filler draws in a slot: the slot's name (spec §11, §13). */
export const FILL_ATTRIBUTE = "data-lf-fill";

export type Structure = {
  /** The page's container markup, attributes sorted and style declarations written `name:value`. */
  readonly html: string;
  readonly calls: readonly DrawCall[];
  readonly events: readonly SurfaceEvent[];
};

/**
 * How the page answers intents, from the next mount. `confirm: true` passes a `confirm` that approves every
 * request; absent, the surface has no `confirm`. `hold: true` makes `onIntent` return a promise that settles on
 * `release()`, as a host does while its answer is in flight.
 */
export type PageSettings = {
  readonly confirm?: boolean;
  readonly hold?: boolean;
  /**
   * The page's fetcher for handle props (spec §11): `answer` is what every read is answered with; `answers` answers a
   * read with no cursor with its first entry and one with cursor `"n"` with entry n (the last for any other cursor), so
   * a page's `next` names the entry after it; `fail` makes it reject with an error whose text no event may carry.
   * Absent, the surface has no `resources`.
   */
  readonly pages?: { readonly answer: Json } | { readonly answers: readonly Json[] } | { readonly fail: true };
  /** The stored view state the surface is given (spec §11); absent, the surface keeps its own map. */
  readonly viewState?: Readonly<Record<string, Json>>;
  /**
   * The page's uploader (spec §11): `token` answers a handle with that token of the resource asked for, `answer` is
   * answered as given, and `fail` rejects with an error whose text no event may carry. Absent, the surface has no
   * `uploads`.
   */
  readonly uploads?: { readonly token: string } | { readonly answer: Json } | { readonly fail: true };
};

/** The text of the error a failing conformance fetcher or uploader rejects with; no `SurfaceEvent` may carry it. */
export const FETCHER_SECRET = "conformance-fetcher-secret";

/** The page's fetcher under `settings`: it records each request, and answers as `pages` says (spec §11). */
export function conformanceFetcher(settings: () => PageSettings, requested: () => ResourceRequest[]): ResourceFetcher {
  return async (request) => {
    requested().push(request);
    const { pages } = settings();
    if (!pages || "fail" in pages) throw new Error(FETCHER_SECRET);
    const answer =
      "answer" in pages ? pages.answer : (pages.answers[Number(request.cursor ?? 0)] ?? pages.answers.at(-1));
    return structuredClone(answer) as never;
  };
}

/** The page's uploader under `settings`: it records the resource asked for and never reads the bytes (spec §11). */
export function conformanceUploader(settings: () => PageSettings, asked: string[]) {
  return async (_bytes: unknown, { resource }: { readonly resource: string }): Promise<never> => {
    asked.push(resource);
    const uploads = settings().uploads;
    if (!uploads || "fail" in uploads) throw new Error(FETCHER_SECRET);
    return structuredClone("token" in uploads ? { $handle: uploads.token, of: resource } : uploads.answer) as never;
  };
}

/** The API a conformance page puts on `window.liveframeConformance`; the suites drive it through Playwright. */
export type ConformancePageApi = {
  mount(input: unknown, styles: Styles, mode?: "fallback" | "keep-last"): void;
  switch(styles: Styles): void;
  configure(settings: PageSettings): void;
  /** Settles every promise a held `onIntent` returned. */
  release(): void;
  intents(): Intent[];
  emissions(): { intent: Intent; origin: IntentOrigin }[];
  /** What the surface handed to `onNavigate`, in order. */
  navigations(): { to: string; origin: IntentOrigin }[];
  /** What the surface reported to `onEvent`, such as `focus-missed`. */
  events(): SurfaceEvent[];
  /** What the page's fetcher was asked for since the last `configure`, in order. */
  requests(): ResourceRequest[];
  /** What the surface handed to `onViewState` since the last `configure`, in order. */
  views(): { next: Record<string, Json>; nodeId: string }[];
  /** The resource each upload since the last `configure` asked the page's uploader for, in order. */
  uploads(): string[];
  /** How many times an implementation drew since the page loaded. */
  renders(): number;
  /** Queues an announcement through a drawn node's `announce` (spec §11). */
  announce(message: string, priority?: "polite" | "assertive"): void;
  /**
   * React only: how many committed draws the renderer made of each node's implementation, by `domId`, since the last
   * mount or hydration. Updates inside an implementation and renders React discards are not counted.
   */
  draws?(): Record<string, number>;
  /**
   * React only: hydrates server markup, inside a Suspense boundary when `suspense` is true, and reports recoverable
   * errors and whether the server nodes were kept.
   */
  hydrate?(
    markup: string,
    input: unknown,
    styles: Styles,
    suspense?: boolean,
  ): Promise<{ errors: string[]; retained: boolean }>;
  /** DOM only: the fallback's markup as the page serializes it, or canonical as `structure` writes it. */
  fallbackMarkup?(canonical?: boolean): string;
  /** DOM only: mounts `input` afresh and reports what it drew. */
  structure?(input: unknown, styles: Styles): Structure;
  /** DOM only: the markup a wholly invalid arrival of `tree` must draw under `styles`. */
  fallbackSurface?(tree: unknown, styles: Styles): string;
};

declare global {
  interface Window {
    liveframeConformance: ConformancePageApi;
  }
}

/**
 * The structure sheet of a catalog that has a `structure` table. It goes first in the document: the app's own CSS is in
 * the page already, and must keep winning, as it does on a page that loads the sheet before it.
 */
export function prependStructure(css: string): void {
  if (!css) return;
  const sheet = document.createElement("style");
  sheet.setAttribute("data-lf-structure", "");
  sheet.textContent = css;
  document.head.prepend(sheet);
}
