import type { Json } from "@arnilo/liveframe";
import { type ImplementationProps, implement } from "@arnilo/liveframe/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Aria from "react-aria-components";
import { DataTable } from "./ui.definitions.gen.ts";
import { useValue } from "./use-value.ts";

/** Rows asked for per read. */
const PAGE = 100;
/** Rows drawn beyond each edge of the viewport, and the first draw before any row is measured. */
const OVERSCAN = 20;
/** The width the selection column takes, in pixels. */
const CHECK_WIDTH = 44;
/** The longest key a selection carries (the `onSelection` items bound). */
const MAX_KEY = 128;
/** At most this many keys fit a selection carry. */
const MAX_KEYS = 256;

type Selection = { readonly mode: "include" | "exclude"; readonly keys: readonly string[] };
type Sort = { readonly column: string; readonly direction: "ascending" | "descending" };
/** The rows read so far, in order, and where reading stands. */
type Loaded = { rows: Json[]; next: string | undefined; done: boolean; failed: boolean };
/** The drawn slice `[start, end)` of the loaded rows, and the measured row height in pixels (0 before a row is drawn). */
type Range = { readonly start: number; readonly end: number; readonly row: number };

const none: Selection = { mode: "include", keys: [] };

/** A row's own member `key`; a validated row is an object, but a cell never trusts more than it must. */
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
  const start = Math.max(0, first - OVERSCAN) & ~1;
  return { start: Math.min(start, loaded & ~1), end: Math.min(loaded, last + OVERSCAN), last };
}

/** The keys React Aria marks selected among the drawn rows; it sees no other row. */
function ariaSelection(selection: Selection, drawnKeys: readonly string[]): Set<string> {
  if (selection.mode === "include") return new Set(selection.keys);
  const excluded = new Set(selection.keys);
  return new Set(drawnKeys.filter((key) => !excluded.has(key)));
}

/**
 * The selection after React Aria's change to the drawn rows. "All" stays "all except these" over rows not drawn or not
 * read yet: a drawn row the user clears joins the exclusions, one they select leaves them. Clearing every box is "none".
 * `undefined` when the result would not fit the carry.
 */
export function nextSelection(
  change: "all" | ReadonlySet<unknown>,
  current: Selection,
  drawnKeys: readonly string[],
): Selection | undefined {
  if (change === "all") return { mode: "exclude", keys: [] };
  let next: Selection = { mode: "include", keys: [...change].map(String) };
  if (current.mode === "exclude" && change.size > 0) {
    const drawn = new Set(drawnKeys);
    const kept = current.keys.filter((key) => !drawn.has(key));
    next = { mode: "exclude", keys: [...kept, ...drawnKeys.filter((key) => !change.has(key))] };
  }
  return next.keys.length <= MAX_KEYS ? next : undefined;
}

/** A resized column's width as the view state holds it, or undefined when React Aria gave no pixel width. */
function pixels(width: unknown): number | undefined {
  const value = typeof width === "number" ? width : Number.NaN;
  return Number.isFinite(value) ? Math.min(2000, Math.max(40, Math.round(value))) : undefined;
}

/**
 * A grid over a collection handle (spec §13): it reads pages through `resource("rows")` in an effect, so the server
 * draws no row, and draws only the rows near the viewport. Padding reserves the rows outside the slice, on a wrapper,
 * so no spacer is a sibling of the rows. Sorting and selecting raise the bound events; scrolling raises none. Column
 * widths are the node's view state: the app saves them, and they come back on the next mount.
 */
export function DataTableView({
  props,
  slot,
  style,
  emit,
  events,
  resource,
  view,
}: ImplementationProps<typeof DataTable>) {
  const reader = resource("rows");
  const viewport = useRef<HTMLDivElement>(null);
  const loaded = useRef<Loaded>({ rows: [], next: undefined, done: false, failed: false });
  const reading = useRef(false);
  const rowHeight = useRef(0);
  const [, setVersion] = useState(0);
  const [range, setRange] = useState<Range>({ start: 0, end: OVERSCAN * 2, row: 0 });
  const [sort, setSort] = useValue<Sort | null>(props.sort ?? null);
  const [selection, setSelection] = useValue<Selection>(props.selection ?? none);
  const [resizing, setResizing] = useState<ReadonlyMap<unknown, unknown>>();
  const selectable = events.onSelection !== undefined;

  /**
   * Reads the next page unless one is in flight or the collection is done. Rows are appended in place: copying them on
   * every page would cost the whole collection each time. An answer for a replaced collection is dropped.
   */
  const readMore = useCallback(() => {
    const state = loaded.current;
    if (reading.current || state.done) return;
    reading.current = true;
    const settle = (apply: () => void) => {
      if (loaded.current !== state) return;
      reading.current = false;
      apply();
      setVersion((v) => v + 1);
    };
    reader.read({ ...(state.next === undefined ? {} : { cursor: state.next }), limit: PAGE }).then(
      (page) =>
        settle(() => {
          for (const row of page.rows) state.rows.push(row);
          state.next = page.next;
          state.done = page.next === undefined;
        }),
      () =>
        settle(() => {
          state.failed = state.done = true;
        }),
    );
  }, [reader]);

  // A new handle (a sort, a filter) is a new collection: start again from its first page.
  useEffect(() => {
    loaded.current = { rows: [], next: undefined, done: false, failed: false };
    reading.current = false;
    setRange((r) => ({ ...r, start: 0, end: OVERSCAN * 2 }));
    viewport.current?.scrollTo({ top: 0 });
    readMore();
  }, [readMore]);

  /**
   * Moves the slice to the scroll position, and reads on when the visible rows near the end of what is loaded. The row
   * height is the mean of the drawn rows, kept until it moves by more than a pixel: rows differ by a fraction of one,
   * and a height taken from whichever row is first would move the slice, which moves the height back.
   */
  const check = useCallback(() => {
    const element = viewport.current;
    if (!element) return;
    const body = element.querySelector("tbody");
    const measured = body?.rows.length ? body.getBoundingClientRect().height / body.rows.length : 0;
    if (Math.abs(measured - rowHeight.current) > 1) rowHeight.current = measured;
    const row = rowHeight.current;
    const count = loaded.current.rows.length;
    if (!(row > 0)) {
      if (count < OVERSCAN * 2) readMore();
      return;
    }
    const head = element.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    const slice = windowOf(element.scrollTop - head, element.clientHeight, row, count);
    setRange((r) => (r.start === slice.start && r.end === slice.end && r.row === row ? r : { ...slice, row }));
    if (slice.last + OVERSCAN >= count) readMore();
  }, [readMore]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    let frame = 0;
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          check();
        });
    };
    element.addEventListener("scroll", schedule, { passive: true });
    return () => {
      element.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [check]);
  // After every draw: a page arrived, or the slice moved.
  useLayoutEffect(check);

  const state = loaded.current;
  const end = Math.min(range.end, state.rows.length);
  const start = Math.min(range.start, end & ~1);
  const seen = new Set<string>();
  const drawn = state.rows.slice(start, end).map((row, i) => {
    const key = rowKeyOf(row, props.rowKey);
    const fresh = key !== undefined && !seen.has(key);
    if (fresh) seen.add(key);
    // A row with no usable key, or a repeated one, still draws; it cannot be selected.
    return { id: fresh ? key : `\u0000${start + i}`, row, selectable: fresh };
  });
  const drawnKeys = drawn.flatMap((item) => (item.selectable ? [item.id] : []));
  const widths = view?.value?.widths ?? [];

  return (
    <div className={slot("root")} style={style}>
      <Aria.ResizableTableContainer
        ref={viewport}
        className={slot("viewport")}
        onResize={setResizing}
        onResizeEnd={(sizes) => {
          setResizing(undefined);
          // React Aria gives pixels for the columns it sized; a column still at its natural width is measured.
          const next = props.columns.map(
            (column) =>
              pixels(sizes.get(column.key)) ??
              pixels(headerOf(viewport.current, column.key)?.getBoundingClientRect().width),
          );
          if (next.every((width) => width !== undefined)) view?.set({ widths: next });
        }}
      >
        <div
          style={{
            paddingBlockStart: start * range.row,
            paddingBlockEnd: Math.max(0, state.rows.length - end) * range.row,
          }}
        >
          <Aria.Table
            aria-label={props.label}
            selectionMode={selectable ? "multiple" : "none"}
            selectedKeys={ariaSelection(selection, drawnKeys)}
            disabledKeys={drawn.filter((item) => !item.selectable).map((item) => item.id)}
            disabledBehavior="selection"
            onSelectionChange={(change) => {
              const next = nextSelection(change, selection, drawnKeys);
              if (!next) return;
              setSelection(next);
              emit("onSelection", next);
            }}
            {...(sort ? { sortDescriptor: sort } : {})}
            onSortChange={({ column, direction }) => {
              const next = { column: String(column), direction };
              setSort(next);
              emit("onSort", next);
            }}
            {...(props.pinned ? { "data-pinned": "" } : {})}
          >
            <Aria.TableHeader>
              {selectable ? (
                <Aria.Column id={"\u0000check"} width={CHECK_WIDTH} className={slot("column")}>
                  <Aria.Checkbox slot="selection" className={slot("check")}>
                    {checkMark}
                  </Aria.Checkbox>
                </Aria.Column>
              ) : null}
              {props.columns.map((column, i) => (
                <Aria.Column
                  key={column.key}
                  id={column.key}
                  isRowHeader={i === 0}
                  allowsSorting={column.sortable ?? false}
                  minWidth={40}
                  maxWidth={2000}
                  {...widthOf(resizing?.get(column.key) ?? widths[i])}
                  className={slot("column")}
                >
                  {({ sortDirection }) => (
                    <span className="starter-data-column">
                      <span className="starter-data-label">{column.label}</span>
                      {sortDirection ? (
                        <span aria-hidden="true">{sortDirection === "ascending" ? "▲" : "▼"}</span>
                      ) : null}
                      <Aria.ColumnResizer className={slot("resizer")} />
                    </span>
                  )}
                </Aria.Column>
              ))}
            </Aria.TableHeader>
            <Aria.TableBody>
              {drawn.map((item) => (
                <Aria.Row key={item.id} id={item.id} className={slot("row")}>
                  {selectable ? (
                    <Aria.Cell className={slot("cell")}>
                      {item.selectable ? (
                        <Aria.Checkbox slot="selection" className={slot("check")}>
                          {checkMark}
                        </Aria.Checkbox>
                      ) : null}
                    </Aria.Cell>
                  ) : null}
                  {props.columns.map((column) => (
                    <Aria.Cell key={column.key} className={slot("cell")}>
                      {cellText(item.row, column.key)}
                    </Aria.Cell>
                  ))}
                </Aria.Row>
              ))}
            </Aria.TableBody>
          </Aria.Table>
        </div>
      </Aria.ResizableTableContainer>
      <p role="status" className={slot("status")}>
        {state.failed ? "Rows could not be loaded." : state.done && !state.rows.length ? "No rows." : ""}
      </p>
    </div>
  );
}

const headerOf = (viewport: HTMLElement | null, key: string) =>
  viewport?.querySelector(`th[data-key="${CSS.escape(key)}"]`);
const widthOf = (width: unknown) => (typeof width === "number" ? { width } : {});
const checkMark = ({ isSelected, isIndeterminate }: Aria.CheckboxRenderProps) => (
  <span aria-hidden="true">{isIndeterminate ? "–" : isSelected ? "✓" : ""}</span>
);

export const dataTable = implement(DataTable, DataTableView);
