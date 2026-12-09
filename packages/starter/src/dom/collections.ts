import type { Json } from "@arnilo/liveframe";
import { type DomImplementation, type DomNode, implement, place } from "@arnilo/liveframe/dom";
import type { ResourceReader } from "@arnilo/liveframe/surface";
import {
  cellText,
  columnPixels,
  DATA_TABLE_CHECK_WIDTH,
  DATA_TABLE_OVERSCAN,
  DATA_TABLE_PAGE,
  type DataTableSelection,
  type DataTableSort,
  drawnSelection,
  emptySelection,
  hostValue,
  nextSelection,
  rowKeyOf,
  windowOf,
} from "../shared.ts";
import { DataTable, Disclosure, Tab, Tabs } from "../ui.definitions.gen.ts";
import { applyStyle, setAttr, setFlag } from "./layout.ts";

type DisclosureState = {
  readonly summary: HTMLElement;
  readonly panel: HTMLDivElement;
  readonly open: ReturnType<typeof hostValue<boolean | undefined>>;
  syncing: boolean;
  latest: DomNode<typeof Disclosure>;
};
const disclosureStates = new WeakMap<Element, DisclosureState>();

type TabsState = {
  readonly list: HTMLDivElement;
  readonly value: ReturnType<typeof hostValue<string>>;
  latest: DomNode<typeof Tabs>;
  render(): void;
};
const tabsStates = new WeakMap<Element, TabsState>();

type LoadedRows = { rows: Json[]; next: string | undefined; done: boolean; failed: boolean };
type DrawnRow = { readonly id: string; readonly row: Json; readonly selectable: boolean };
type DataTableState = {
  readonly viewport: HTMLDivElement;
  readonly spacer: HTMLDivElement;
  readonly table: HTMLTableElement;
  readonly thead: HTMLTableSectionElement;
  readonly tbody: HTMLTableSectionElement;
  readonly status: HTMLParagraphElement;
  readonly sort: ReturnType<typeof hostValue<DataTableSort | null>>;
  readonly selection: ReturnType<typeof hostValue<DataTableSelection>>;
  latest: DomNode<typeof DataTable>;
  reader: ResourceReader | undefined;
  loaded: LoadedRows;
  reading: boolean;
  rowHeight: number;
  range: { start: number; end: number; row: number };
  resizing: Map<string, number> | undefined;
  focusedRow: number;
  drawn: DrawnRow[];
  drawnKeys: string[];
  frame: number;
  readMore(): void;
  check(): void;
  renderHead(): void;
  renderBody(): void;
  renderStatus(): void;
  dispose(): void;
};
const dataTableStates = new WeakMap<Element, DataTableState>();

/** Collection and navigation primitives for `/dom`: `tabs`, `tab`, `disclosure`, `dataTable`. */
export const domCollections: DomImplementation[] = [
  implement(Disclosure, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDetailsElement | undefined) ?? doc.createElement("details");
    let state = disclosureStates.get(root);
    if (!state) {
      const summary = doc.createElement("summary");
      const panel = doc.createElement("div");
      root.append(summary, panel);
      const open = hostValue<boolean | undefined>(node.props.open);
      const entry: DisclosureState = { summary, panel, open, syncing: false, latest: node };
      if (node.props.open !== undefined) {
        entry.syncing = true;
        root.open = node.props.open;
        entry.syncing = false;
      }
      root.addEventListener("toggle", () => {
        if (entry.syncing) return;
        entry.open.set(root.open);
        void entry.latest.emit("onToggle", root.open);
      });
      state = entry;
      disclosureStates.set(root, state);
    } else {
      state.latest = node;
      const [next, changed] = state.open.sync(node.props.open);
      if (changed && next !== undefined && root.open !== next) {
        state.syncing = true;
        root.open = next;
        state.syncing = false;
      }
    }
    root.className = node.slot("root");
    applyStyle(root, node.style);
    state.summary.className = node.slot("summary");
    state.summary.textContent = node.props.label;
    state.panel.className = node.slot("panel");
    place(state.panel, node.children);
    return root;
  }),
  implement(Tabs, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let state = tabsStates.get(root);
    if (!state) {
      const list = doc.createElement("div");
      list.setAttribute("role", "tablist");
      root.append(list);
      const initial = node.props.value ?? String(node.items[0]?.props.value ?? "");
      const value = hostValue(initial);
      const entry: TabsState = {
        list,
        value,
        latest: node,
        render() {
          const current = entry.latest;
          const d = current.portal.ownerDocument;
          const selected = entry.value.get();
          const tabs: HTMLDivElement[] = [];
          let activePanel: HTMLDivElement | undefined;
          for (const item of current.items) {
            const itemValue = String(item.props.value ?? "");
            const isSelected = itemValue === selected;
            const disabled = item.props.disabled === true;
            const tabId = `${item.domId}-tab`;
            const panelId = `${item.domId}-panel`;

            const tab = d.createElement("div");
            tab.id = tabId;
            tab.setAttribute("role", "tab");
            tab.className = item.slot("root");
            applyStyle(tab, item.style);
            tab.tabIndex = disabled ? -1 : isSelected ? 0 : -1;
            tab.setAttribute("aria-selected", isSelected ? "true" : "false");
            tab.setAttribute("aria-controls", panelId);
            setFlag(tab, "data-selected", isSelected);
            setFlag(tab, "data-disabled", disabled);
            setAttr(tab, "aria-disabled", disabled ? "true" : undefined);

            const label = d.createElement("span");
            label.className = item.slot("label");
            label.textContent = String(item.props.label ?? "");
            tab.append(label);
            if (typeof item.props.count === "string") {
              const count = d.createElement("span");
              count.className = item.slot("count");
              count.textContent = item.props.count;
              tab.append(count);
            }
            tab.addEventListener("click", () => {
              if (disabled || entry.value.get() === itemValue) return;
              entry.value.set(itemValue);
              entry.render();
              void entry.latest.emit("onChange", itemValue);
            });
            tabs.push(tab);

            if (isSelected) {
              const panel = d.createElement("div");
              panel.id = panelId;
              panel.setAttribute("role", "tabpanel");
              panel.setAttribute("aria-labelledby", tabId);
              panel.tabIndex = 0;
              panel.className = `${current.slot("panel")} ${item.slot("panel")}`;
              place(panel, item.children);
              activePanel = panel;
            }
          }
          place(entry.list, tabs);
          place(root, activePanel ? [entry.list, activePanel] : [entry.list]);
        },
      };
      list.addEventListener("keydown", (event) => {
        const enabled = entry.latest.items.filter((item) => item.props.disabled !== true);
        if (enabled.length === 0) return;
        const currentValue = entry.value.get();
        const index = enabled.findIndex((item) => String(item.props.value ?? "") === currentValue);
        let nextIndex = -1;
        if (event.key === "ArrowRight") nextIndex = (index + 1 + enabled.length) % enabled.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + enabled.length) % enabled.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = enabled.length - 1;
        if (nextIndex < 0) return;
        event.preventDefault();
        const chosen = enabled[nextIndex];
        if (!chosen) return;
        const nextValue = String(chosen.props.value ?? "");
        if (nextValue === currentValue) return;
        entry.value.set(nextValue);
        entry.render();
        const tabEl = entry.list.querySelector<HTMLElement>(`#${CSS.escape(`${chosen.domId}-tab`)}`);
        tabEl?.focus({ preventScroll: true });
        void entry.latest.emit("onChange", nextValue);
      });
      state = entry;
      tabsStates.set(root, state);
    }
    state.latest = node;
    state.value.sync(node.props.value ?? String(node.items[0]?.props.value ?? ""));
    root.className = node.slot("root");
    applyStyle(root, node.style);
    state.list.className = node.slot("list");
    state.list.setAttribute("aria-label", node.props.label);
    state.render();
    return root;
  }),
  // Drawn by its `tabs`, like `menuItem`; this binding satisfies the registry.
  implement(Tab, (node, element) => {
    const doc = node.portal.ownerDocument;
    const el = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    el.setAttribute("role", "tab");
    el.className = node.slot("root");
    applyStyle(el, node.style);
    const disabled = node.props.disabled ?? false;
    setFlag(el, "data-disabled", disabled);
    setAttr(el, "aria-disabled", disabled ? "true" : undefined);
    const label = doc.createElement("span");
    label.className = node.slot("label");
    label.textContent = node.props.label;
    const children: HTMLElement[] = [label];
    if (node.props.count !== undefined) {
      const count = doc.createElement("span");
      count.className = node.slot("count");
      count.textContent = node.props.count;
      children.push(count);
    }
    place(el, children);
    return el;
  }),
  implement(
    DataTable,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      let state = dataTableStates.get(root);
      if (!state) {
        const viewport = doc.createElement("div");
        const spacer = doc.createElement("div");
        const table = doc.createElement("table");
        table.setAttribute("role", "grid");
        table.tabIndex = 0;
        const thead = doc.createElement("thead");
        const tbody = doc.createElement("tbody");
        table.append(thead, tbody);
        spacer.append(table);
        viewport.append(spacer);
        const status = doc.createElement("p");
        status.setAttribute("role", "status");
        root.append(viewport, status);

        const sortCell = hostValue<DataTableSort | null>(node.props.sort ?? null);
        const selectionCell = hostValue<DataTableSelection>(node.props.selection ?? emptySelection);
        const entry: DataTableState = {
          viewport,
          spacer,
          table,
          thead,
          tbody,
          status,
          sort: sortCell,
          selection: selectionCell,
          latest: node,
          reader: undefined,
          loaded: { rows: [], next: undefined, done: false, failed: false },
          reading: false,
          rowHeight: 0,
          range: { start: 0, end: DATA_TABLE_OVERSCAN * 2, row: 0 },
          resizing: undefined,
          focusedRow: 0,
          drawn: [],
          drawnKeys: [],
          frame: 0,
          readMore() {
            const loaded = entry.loaded;
            if (entry.reading || loaded.done || !entry.reader) return;
            entry.reading = true;
            const settle = (apply: () => void) => {
              if (entry.loaded !== loaded) return;
              entry.reading = false;
              apply();
              entry.renderBody();
              entry.renderHead();
              entry.renderStatus();
              entry.check();
            };
            entry.reader
              .read({ ...(loaded.next === undefined ? {} : { cursor: loaded.next }), limit: DATA_TABLE_PAGE })
              .then(
                (page) =>
                  settle(() => {
                    for (const row of page.rows) loaded.rows.push(row);
                    loaded.next = page.next;
                    loaded.done = page.next === undefined;
                  }),
                () =>
                  settle(() => {
                    loaded.failed = loaded.done = true;
                  }),
              );
          },
          check() {
            const measured = entry.tbody.rows.length
              ? entry.tbody.getBoundingClientRect().height / entry.tbody.rows.length
              : 0;
            if (Math.abs(measured - entry.rowHeight) > 1) entry.rowHeight = measured;
            const row = entry.rowHeight;
            const count = entry.loaded.rows.length;
            if (!(row > 0)) {
              if (count < DATA_TABLE_OVERSCAN * 2) entry.readMore();
              return;
            }
            const head = entry.thead.getBoundingClientRect().height;
            const slice = windowOf(entry.viewport.scrollTop - head, entry.viewport.clientHeight, row, count);
            if (slice.start !== entry.range.start || slice.end !== entry.range.end || row !== entry.range.row) {
              entry.range = { start: slice.start, end: slice.end, row };
              entry.renderBody();
              entry.renderHead();
            }
            if (slice.last + DATA_TABLE_OVERSCAN >= count) entry.readMore();
          },
          renderHead() {
            const current = entry.latest;
            const d = current.portal.ownerDocument;
            const selectable = current.events.onSelection !== undefined;
            const sel = entry.selection.get();
            const sort = entry.sort.get();
            const widths = current.view?.value?.widths ?? [];
            const tr = d.createElement("tr");
            tr.setAttribute("role", "row");

            if (selectable) {
              const th = d.createElement("th");
              th.setAttribute("role", "columnheader");
              th.className = current.slot("column");
              th.style.width = `${DATA_TABLE_CHECK_WIDTH}px`;
              const label = d.createElement("label");
              label.className = current.slot("check");
              const input = d.createElement("input");
              input.type = "checkbox";
              input.className = "starter-sr-only";
              input.setAttribute("aria-label", "Select All");
              const allSelected = sel.mode === "exclude" && sel.keys.length === 0;
              const someSelected =
                !allSelected && (sel.mode === "exclude" || (sel.mode === "include" && sel.keys.length > 0));
              input.checked = allSelected;
              input.indeterminate = someSelected;
              setFlag(label, "data-selected", allSelected || someSelected);
              const mark = d.createElement("span");
              mark.setAttribute("aria-hidden", "true");
              mark.textContent = someSelected ? "–" : allSelected ? "✓" : "";
              input.addEventListener("change", () => {
                const next = nextSelection(allSelected ? new Set() : "all", entry.selection.get(), entry.drawnKeys);
                if (!next) return;
                entry.selection.set(next);
                entry.renderHead();
                entry.renderBody();
                void entry.latest.emit("onSelection", next);
              });
              label.append(input, mark);
              th.append(label);
              tr.append(th);
            }

            const commitWidths = (override?: ReadonlyMap<string, number>) => {
              const nextWidths = current.props.columns.map((column) => {
                const overridden = override?.get(column.key);
                if (overridden !== undefined) return columnPixels(overridden);
                const th = entry.thead.querySelector<HTMLElement>(`th[data-key="${CSS.escape(column.key)}"]`);
                return columnPixels(th?.getBoundingClientRect().width);
              });
              if (nextWidths.every((w) => w !== undefined)) current.view?.set({ widths: nextWidths });
            };

            const columnWidths: (number | undefined)[] = [];
            for (let i = 0; i < current.props.columns.length; i++) {
              const column = current.props.columns[i];
              if (!column) continue;
              const th = d.createElement("th");
              th.setAttribute("role", "columnheader");
              th.setAttribute("data-key", column.key);
              th.className = current.slot("column");
              const activeWidth = entry.resizing?.get(column.key) ?? widths[i];
              columnWidths.push(typeof activeWidth === "number" ? activeWidth : undefined);
              if (typeof activeWidth === "number") th.style.width = `${activeWidth}px`;
              if (sort && sort.column === column.key) th.setAttribute("aria-sort", sort.direction);

              const inner = d.createElement("span");
              inner.className = "starter-data-column";
              const labelSpan = d.createElement("span");
              labelSpan.className = "starter-data-label";
              labelSpan.textContent = column.label;
              inner.append(labelSpan);

              if (sort && sort.column === column.key) {
                const arrow = d.createElement("span");
                arrow.setAttribute("aria-hidden", "true");
                arrow.textContent = sort.direction === "ascending" ? "▲" : "▼";
                inner.append(arrow);
              }

              const resizer = d.createElement("div");
              resizer.setAttribute("role", "slider");
              resizer.setAttribute("aria-label", `Resizer ${column.label}`);
              resizer.setAttribute("aria-valuemin", "40");
              resizer.setAttribute("aria-valuemax", "2000");
              if (typeof activeWidth === "number") resizer.setAttribute("aria-valuenow", String(activeWidth));
              resizer.tabIndex = 0;
              resizer.className = current.slot("resizer");
              resizer.addEventListener("click", (event) => event.stopPropagation());
              resizer.addEventListener("pointerdown", (event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                const startX = event.clientX;
                const pointerId = event.pointerId;
                const map = new Map<string, number>();
                const headers = new Map<string, HTMLTableCellElement>();
                for (const col of current.props.columns) {
                  const header = entry.thead.querySelector<HTMLTableCellElement>(
                    `th[data-key="${CSS.escape(col.key)}"]`,
                  );
                  if (!header) continue;
                  headers.set(col.key, header);
                  const w = columnPixels(header.getBoundingClientRect().width) ?? 120;
                  map.set(col.key, w);
                }
                const startWidth = map.get(column.key) ?? 120;
                const applyWidths = () => {
                  let total = selectable ? DATA_TABLE_CHECK_WIDTH : 0;
                  for (const [key, w] of map) {
                    const header = headers.get(key);
                    if (header) header.style.width = `${w}px`;
                    total += w;
                  }
                  entry.table.style.width = `${total}px`;
                };
                try {
                  resizer.setPointerCapture(pointerId);
                } catch {}
                const onMove = (move: PointerEvent) => {
                  if (move.pointerId !== pointerId) return;
                  const width = columnPixels(startWidth + (move.clientX - startX));
                  if (width === undefined) return;
                  map.set(column.key, width);
                  entry.resizing = map;
                  applyWidths();
                  resizer.setAttribute("aria-valuenow", String(width));
                };
                const onEnd = (end: PointerEvent) => {
                  if (end.pointerId !== pointerId) return;
                  resizer.removeEventListener("pointermove", onMove);
                  resizer.removeEventListener("pointerup", onEnd);
                  resizer.removeEventListener("pointercancel", onEnd);
                  entry.resizing = undefined;
                  commitWidths(map);
                };
                resizer.addEventListener("pointermove", onMove);
                resizer.addEventListener("pointerup", onEnd);
                resizer.addEventListener("pointercancel", onEnd);
              });
              resizer.addEventListener("keydown", (event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                event.stopPropagation();
                const step = event.key === "ArrowRight" ? 10 : -10;
                const width = columnPixels(th.getBoundingClientRect().width + step);
                if (width === undefined) return;
                th.style.width = `${width}px`;
                commitWidths(new Map([[column.key, width]]));
              });
              inner.append(resizer);
              th.append(inner);

              if (column.sortable) {
                th.addEventListener("click", () => {
                  const prev = entry.sort.get();
                  const direction: "ascending" | "descending" =
                    prev && prev.column === column.key && prev.direction === "ascending" ? "descending" : "ascending";
                  const nextSort: DataTableSort = { column: column.key, direction };
                  entry.sort.set(nextSort);
                  entry.renderHead();
                  void entry.latest.emit("onSort", nextSort);
                });
              }
              tr.append(th);
            }
            if (columnWidths.length > 0 && columnWidths.every((w): w is number => w !== undefined)) {
              const total = (selectable ? DATA_TABLE_CHECK_WIDTH : 0) + columnWidths.reduce((a, b) => a + b, 0);
              entry.table.style.width = `${total}px`;
            } else {
              entry.table.style.width = "";
            }
            place(entry.thead, [tr]);
          },
          renderBody() {
            const current = entry.latest;
            const d = current.portal.ownerDocument;
            const selectable = current.events.onSelection !== undefined;
            const end = Math.min(entry.range.end, entry.loaded.rows.length);
            const start = Math.min(entry.range.start, end & ~1);
            entry.spacer.style.paddingBlockStart = `${start * entry.range.row}px`;
            entry.spacer.style.paddingBlockEnd = `${Math.max(0, entry.loaded.rows.length - end) * entry.range.row}px`;

            const seen = new Set<string>();
            const drawn: DrawnRow[] = entry.loaded.rows.slice(start, end).map((row, i) => {
              const key = rowKeyOf(row, current.props.rowKey);
              const fresh = key !== undefined && !seen.has(key);
              if (fresh) seen.add(key);
              return { id: fresh ? key : `\u0000${start + i}`, row, selectable: fresh };
            });
            const drawnKeys = drawn.flatMap((item) => (item.selectable ? [item.id] : []));
            entry.drawn = drawn;
            entry.drawnKeys = drawnKeys;

            const selectedSet = drawnSelection(entry.selection.get(), drawnKeys);
            const rowClass = current.slot("row");
            const cellClass = current.slot("cell");
            const checkClass = current.slot("check");
            const toggleRow = (item: DrawnRow) => {
              if (!selectable || !item.selectable) return;
              const currentSelected = drawnSelection(entry.selection.get(), entry.drawnKeys);
              if (currentSelected.has(item.id)) currentSelected.delete(item.id);
              else currentSelected.add(item.id);
              const next = nextSelection(currentSelected, entry.selection.get(), entry.drawnKeys);
              if (!next) return;
              entry.selection.set(next);
              entry.renderHead();
              entry.renderBody();
              void entry.latest.emit("onSelection", next);
            };

            const rows: HTMLTableRowElement[] = [];
            for (let i = 0; i < drawn.length; i++) {
              const item = drawn[i];
              if (!item) continue;
              const tr = d.createElement("tr");
              tr.setAttribute("role", "row");
              tr.className = rowClass;
              tr.tabIndex = i === entry.focusedRow ? 0 : -1;
              const isSelected = selectable && item.selectable && selectedSet.has(item.id);
              if (selectable) {
                tr.setAttribute("aria-selected", isSelected ? "true" : "false");
                setFlag(tr, "data-selected", isSelected);
              }
              const rowIndex = i;
              tr.addEventListener("focus", () => {
                entry.focusedRow = rowIndex;
              });
              tr.addEventListener("keydown", (event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  const next = entry.tbody.rows[rowIndex + 1];
                  if (next) {
                    entry.focusedRow = rowIndex + 1;
                    next.tabIndex = 0;
                    tr.tabIndex = -1;
                    next.focus({ preventScroll: false });
                  }
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  const prev = entry.tbody.rows[rowIndex - 1];
                  if (prev) {
                    entry.focusedRow = rowIndex - 1;
                    prev.tabIndex = 0;
                    tr.tabIndex = -1;
                    prev.focus({ preventScroll: false });
                  }
                } else if (event.key === " ") {
                  event.preventDefault();
                  toggleRow(item);
                  const kept = entry.tbody.rows[rowIndex];
                  kept?.focus({ preventScroll: true });
                }
              });

              const firstColumn = current.props.columns[0];
              const rowLabel = firstColumn ? cellText(item.row, firstColumn.key) : item.id;
              if (selectable) {
                const td = d.createElement("td");
                td.setAttribute("role", "gridcell");
                td.className = cellClass;
                if (item.selectable) {
                  const label = d.createElement("label");
                  label.className = checkClass;
                  setFlag(label, "data-selected", isSelected);
                  const input = d.createElement("input");
                  input.type = "checkbox";
                  input.className = "starter-sr-only";
                  input.setAttribute("aria-label", `Select ${rowLabel}`);
                  input.checked = isSelected;
                  input.addEventListener("change", () => toggleRow(item));
                  const mark = d.createElement("span");
                  mark.setAttribute("aria-hidden", "true");
                  mark.textContent = isSelected ? "✓" : "";
                  label.append(input, mark);
                  td.append(label);
                }
                tr.append(td);
              }

              for (let c = 0; c < current.props.columns.length; c++) {
                const column = current.props.columns[c];
                if (!column) continue;
                const cell = d.createElement(c === 0 ? "th" : "td");
                cell.setAttribute("role", c === 0 ? "rowheader" : "gridcell");
                cell.className = cellClass;
                cell.textContent = cellText(item.row, column.key);
                tr.append(cell);
              }
              rows.push(tr);
            }
            place(entry.tbody, rows);
          },
          renderStatus() {
            const loaded = entry.loaded;
            entry.status.textContent = loaded.failed
              ? "Rows could not be loaded."
              : loaded.done && !loaded.rows.length
                ? "No rows."
                : "";
          },
          dispose() {
            const view = viewport.ownerDocument.defaultView;
            if (entry.frame && view) view.cancelAnimationFrame(entry.frame);
            entry.frame = 0;
            viewport.removeEventListener("scroll", onScroll);
          },
        };

        const view = doc.defaultView;
        const onScroll = () => {
          if (!entry.frame && view) {
            entry.frame = view.requestAnimationFrame(() => {
              entry.frame = 0;
              entry.check();
            });
          }
        };
        viewport.addEventListener("scroll", onScroll, { passive: true });
        table.addEventListener("keydown", (event) => {
          if (event.target !== table) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            const target = entry.tbody.rows[1] ?? entry.tbody.rows[0];
            if (target) {
              entry.focusedRow = target === entry.tbody.rows[1] ? 1 : 0;
              target.tabIndex = 0;
              target.focus({ preventScroll: false });
            }
          }
        });

        state = entry;
        dataTableStates.set(root, state);
      }

      state.latest = node;
      state.sort.sync(node.props.sort ?? null);
      state.selection.sync(node.props.selection ?? emptySelection);
      const selectable = node.events.onSelection !== undefined;
      root.className = node.slot("root");
      applyStyle(root, node.style);
      state.viewport.className = node.slot("viewport");
      state.table.setAttribute("aria-label", node.props.label);
      setAttr(state.table, "aria-multiselectable", selectable ? "true" : undefined);
      setFlag(state.table, "data-pinned", node.props.pinned === true);
      state.status.className = node.slot("status");

      const reader = node.resource("rows");
      if (reader !== state.reader) {
        state.reader = reader;
        state.loaded = { rows: [], next: undefined, done: false, failed: false };
        state.reading = false;
        state.range = { start: 0, end: DATA_TABLE_OVERSCAN * 2, row: state.rowHeight };
        state.viewport.scrollTo({ top: 0 });
        state.readMore();
      }
      state.renderHead();
      state.renderBody();
      state.renderStatus();
      return root;
    },
    {
      dispose(element) {
        const state = dataTableStates.get(element);
        state?.dispose();
        dataTableStates.delete(element);
      },
    },
  ),
];
