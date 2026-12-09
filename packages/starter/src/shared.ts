import type { Json } from "@arnilo/liveframe";
import type { Describe } from "@arnilo/liveframe/dom";

/**
 * Resolves a host-owned value against an incoming prop: when the incoming prop changes, the host wins; between host
 * updates, the local value stays. Shared by React's `useValue` hook and the DOM implementations.
 */
export function syncValue<T>(current: T, previous: T, incoming: T): readonly [value: T, previous: T, changed: boolean] {
  return previous !== incoming ? [incoming, incoming, true] : [current, previous, false];
}

/** A mutable cell for a DOM control whose value follows the host when `incoming` changes and stays local between. */
export function hostValue<T>(initial: T): {
  get(): T;
  sync(incoming: T): readonly [value: T, changed: boolean];
  set(next: T): void;
} {
  let value = initial;
  let previous = initial;
  return {
    get: () => value,
    sync(incoming: T) {
      const [next, prev, changed] = syncValue(value, previous, incoming);
      value = next;
      previous = prev;
      return [value, changed] as const;
    },
    set(next: T) {
      value = next;
    },
  };
}

export const layoutTags = {
  section: "section",
  article: "article",
  aside: "aside",
  header: "header",
  footer: "footer",
  nav: "nav",
  list: "ul",
  listItem: "li",
  terms: "dl",
  term: "dt",
  detail: "dd",
  form: "form",
  group: "div",
  figure: "figure",
  status: "div",
  alert: "div",
} as const;

export const layoutRoles = { group: "group", status: "status", alert: "alert" } as const;
export type Semantics = keyof typeof layoutTags;

/** What the starter says at each step of a drag; the library ships no announcement text (spec §11). */
export const describeDrag: Describe = (step) => {
  switch (step.type) {
    case "lifted":
      return "Picked up. Use the arrow keys to move, Space to drop, Escape to cancel.";
    case "moved":
      return step.before ? "Moved." : "Moved to the end.";
    case "over":
      return step.target ? "Over a drop target." : "Not over a drop target.";
    case "dropped":
      return "Dropped.";
    case "cancelled":
      return "Move cancelled.";
  }
};

// A small generic glyph set. Replace it with your icon registry. `starter.ui@2` declares exactly these names in
// `vocabulary.icons`, so the `◇` fallback is reachable only through `starter.ui@1`, whose icon names are any string.
export const glyphs: Readonly<Record<string, string>> = {
  check: "✓",
  close: "×",
  plus: "+",
  minus: "−",
  alert: "!",
  info: "i",
  search: "⌕",
  "chevron-down": "⌄",
  "chevron-right": "›",
  "arrow-right": "→",
  refresh: "↻",
};
export const glyph = (name: string): string => glyphs[name] ?? "◇";

/** Ticks with a 1, 2 or 5 step over a range that always holds zero, so bars stand on a zero baseline. */
export function scale(values: readonly number[]) {
  let low = 0;
  let high = 0;
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (low === high) high = 1;
  const raw = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = (raw / power <= 1 ? 1 : raw / power <= 2 ? 2 : raw / power <= 5 ? 5 : 10) * power;
  const from = Math.floor(low / step) * step;
  const to = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let tick = from; tick <= to + step / 2; tick += step) ticks.push(Number(tick.toPrecision(12)));
  /** A value's position from the top of the plot, in percent. */
  const y = (value: number) => ((to - value) / (to - from)) * 100;
  return { ticks, y };
}

export type Series = { readonly name: string; readonly values: readonly number[] };
export const seriesSlots = ["series1", "series2", "series3", "series4"] as const;

/** The chart's text alternative: every drawn point, by series. */
export function describeChart(labels: readonly string[], series: readonly Series[]): string {
  const points = (s: Series) =>
    s.values
      .slice(0, labels.length)
      .map((value, i) => `${labels[i]} ${value}`)
      .join(", ");
  return series.map((s) => `${s.name}: ${points(s)}`).join("; ");
}

/**
 * The bounds a slider or progress bar draws with. A `maximum` at or below `minimum` cannot be checked by a schema, so it
 * collapses onto `minimum`, and the value is clamped into the range.
 */
export function range(minimum = 0, maximum = 100, value?: number | null) {
  const high = Math.max(minimum, maximum);
  const clamped = value == null ? undefined : Math.min(high, Math.max(minimum, value));
  return { minimum, maximum: high, value: clamped, empty: high === minimum };
}

/** The fill is the one geometry these controls compute: a position, never a colour (law 3). */
export const fillEnd = (minimum: number, maximum: number, value: number): string =>
  `${maximum > minimum ? 100 - ((value - minimum) / (maximum - minimum)) * 100 : 100}%`;

/**
 * Whether a meter's value lies outside the region its `optimum` is in, as `<meter>` defines the regions: below `low`,
 * between `low` and `high`, above `high`. Without an `optimum`, or with neither bound, no value is out of it.
 */
export function outsideOptimum(
  value: number,
  bounds: {
    readonly low?: number | undefined;
    readonly high?: number | undefined;
    readonly optimum?: number | undefined;
  },
): boolean {
  const { low, high, optimum } = bounds;
  if (optimum === undefined || (low === undefined && high === undefined)) return false;
  const region = (n: number) => (low !== undefined && n < low ? 0 : high !== undefined && n > high ? 2 : 1);
  return region(value) !== region(optimum);
}

/** A byte count as a person reads it: `512 B`, `2 KB`, `1.5 MB`, in powers of 1,024. */
export function byteSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(value < 10 && unit > 0 ? 1 : 0))} ${units[unit]}`;
}

/** What an upload shows before a file is picked: the types it takes and the largest size, as its props give them. */
export function uploadHint(accept: readonly string[] | undefined, maxBytes: number | undefined): string {
  return [accept?.length ? `Accepts ${accept.join(", ")}` : "", maxBytes ? `Up to ${byteSize(maxBytes)}` : ""]
    .filter(Boolean)
    .join(" · ");
}

/** Validates an ISO `YYYY-MM-DD` string as a real calendar day, or returns null (e.g. `2026-02-30` → null). */
export function parseIsoDate(
  value: string | null | undefined,
): { readonly year: number; readonly month: number; readonly day: number; readonly iso: string } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day
    ? { year, month, day, iso: value }
    : null;
}

/** Formats calendar parts into an ISO `YYYY-MM-DD` string. */
export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Days in a calendar month (1..12); defaults to a leap year when `year` is unknown. */
export function daysInMonth(year: number | null, month: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year ?? 2000, month, 0);
  return date.getUTCDate();
}

/** Rows asked for per `dataTable` read. */
export const DATA_TABLE_PAGE = 100;
/** Rows drawn beyond each edge of the `dataTable` viewport, and the first draw before any row is measured. */
export const DATA_TABLE_OVERSCAN = 20;
/** The width the `dataTable` selection column takes, in pixels. */
export const DATA_TABLE_CHECK_WIDTH = 44;
/** The longest key a `dataTable` selection carries (the `onSelection` items bound). */
const MAX_KEY = 128;
/** At most this many keys fit a `dataTable` selection carry. */
const MAX_KEYS = 256;

export type DataTableSelection = { readonly mode: "include" | "exclude"; readonly keys: readonly string[] };
export type DataTableSort = { readonly column: string; readonly direction: "ascending" | "descending" };
export const emptySelection: DataTableSelection = { mode: "include", keys: [] };

const member = (row: Json, key: string): Json | undefined =>
  row !== null && typeof row === "object" && !Array.isArray(row) && Object.hasOwn(row, key)
    ? (row as { readonly [key: string]: Json })[key]
    : undefined;

/**
 * A row's selection key: its `rowKey` member as text, when that is a string or an integer short enough to carry.
 * Any other row cannot be selected.
 */
export function rowKeyOf(row: Json, rowKey: string): string | undefined {
  const value = member(row, rowKey);
  const key = typeof value === "string" || Number.isInteger(value) ? String(value) : undefined;
  return key !== undefined && [...key].length <= MAX_KEY ? key : undefined;
}

/** What a cell draws: the row's scalar member at `key` as text; an absent, null or structured member draws nothing. */
export function cellText(row: Json, key: string): string {
  const value = member(row, key);
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}

/**
 * The drawn slice for a scroll position: the visible rows and `OVERSCAN` more each side. It starts at an even index, so
 * the design system's `alternate` (`:nth-child(even)`) stripes the same rows wherever the window is.
 */
export function windowOf(scrollTop: number, height: number, row: number, loaded: number) {
  const first = Math.floor(Math.max(0, scrollTop) / row);
  const last = Math.ceil((Math.max(0, scrollTop) + height) / row);
  const start = Math.max(0, first - DATA_TABLE_OVERSCAN) & ~1;
  return { start: Math.min(start, loaded & ~1), end: Math.min(loaded, last + DATA_TABLE_OVERSCAN), last };
}

/** The keys marked selected among the drawn rows. */
export function drawnSelection(selection: DataTableSelection, drawnKeys: readonly string[]): Set<string> {
  if (selection.mode === "include") return new Set(selection.keys);
  const excluded = new Set(selection.keys);
  return new Set(drawnKeys.filter((key) => !excluded.has(key)));
}

/**
 * The selection after a change to the drawn rows. "All" stays "all except these" over rows not drawn or not read yet:
 * a drawn row the user clears joins the exclusions, one they select leaves them. Clearing every box is "none".
 * `undefined` when the result would not fit the carry.
 */
export function nextSelection(
  change: "all" | ReadonlySet<unknown>,
  current: DataTableSelection,
  drawnKeys: readonly string[],
): DataTableSelection | undefined {
  if (change === "all") return { mode: "exclude", keys: [] };
  let next: DataTableSelection = { mode: "include", keys: [...change].map(String) };
  if (current.mode === "exclude" && change.size > 0) {
    const drawn = new Set(drawnKeys);
    const kept = current.keys.filter((key) => !drawn.has(key));
    next = { mode: "exclude", keys: [...kept, ...drawnKeys.filter((key) => !change.has(key))] };
  }
  return next.keys.length <= MAX_KEYS ? next : undefined;
}

/** A resized column's width clamped to the `dataTable` bounds, or undefined when not a finite number. */
export function columnPixels(width: unknown): number | undefined {
  const value = typeof width === "number" ? width : Number.NaN;
  return Number.isFinite(value) ? Math.min(2000, Math.max(40, Math.round(value))) : undefined;
}
