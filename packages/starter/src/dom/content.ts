import { type DomImplementation, type DomNode, implement, place } from "@arnilo/liveframe/dom";
import { type Inline, parseRichText } from "../rich-text.ts";
import { describeChart, glyph, type Series, scale, seriesSlots } from "../shared.ts";
import {
  Chart,
  Heading,
  Hint,
  Icon,
  Image,
  Link,
  RichText,
  Table,
  TableCell,
  TableRow,
  Text,
} from "../ui.definitions.gen.ts";
import {
  Icon as IconV2,
  Image as ImageV2,
  TableCell as TableCellV2,
  TableRow as TableRowV2,
} from "../ui.v2.definitions.gen.ts";
import { applyStyle, setAttr } from "./layout.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(doc: Document, tag: string, attrs: Readonly<Record<string, string | number>> = {}): SVGElement {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

type RichSlot = (name: "code" | "link") => string;

/** Builds inline DOM nodes from parsed rich text using only `createElement`/`createTextNode` (law 1). */
function buildInline(doc: Document, child: Inline, slot: RichSlot): Node {
  if (typeof child === "string") return doc.createTextNode(child);
  if (child.type === "strong") {
    const strong = doc.createElement("strong");
    for (const part of child.children) strong.append(buildInline(doc, part, slot));
    return strong;
  }
  if (child.type === "em") {
    const em = doc.createElement("em");
    em.textContent = child.text;
    return em;
  }
  if (child.type === "code") {
    const code = doc.createElement("code");
    code.className = slot("code");
    code.textContent = child.text;
    return code;
  }
  const link = doc.createElement("a");
  link.href = child.target;
  link.className = slot("link");
  link.textContent = child.label;
  return link;
}

function drawIcon(node: DomNode<typeof Icon>, element: Element | undefined): Element {
  const el = (element as HTMLSpanElement | undefined) ?? node.portal.ownerDocument.createElement("span");
  el.setAttribute("role", "img");
  setAttr(el, "aria-label", node.props.label);
  setAttr(el, "aria-hidden", !node.props.label ? "true" : undefined);
  el.className = node.slot("root");
  applyStyle(el, node.style);
  el.setAttribute("data-icon", node.props.name);
  el.textContent = glyph(node.props.name);
  return el;
}

function drawImage(node: DomNode<typeof Image>, element: Element | undefined): Element {
  const el = (element as HTMLImageElement | undefined) ?? node.portal.ownerDocument.createElement("img");
  el.src = node.props.src;
  el.alt = node.props.alt;
  el.className = node.slot("root");
  applyStyle(el, node.style);
  return el;
}

function drawTableRow(node: DomNode<typeof TableRow>, element: Element | undefined): Element {
  const el = (element as HTMLTableRowElement | undefined) ?? node.portal.ownerDocument.createElement("tr");
  el.className = node.slot("root");
  applyStyle(el, node.style);
  place(el, node.children);
  return el;
}

function drawTableCell(node: DomNode<typeof TableCell>, element: Element | undefined): Element {
  const tag = node.props.header === undefined ? "td" : "th";
  const el =
    element && element.localName === tag
      ? (element as HTMLTableCellElement)
      : node.portal.ownerDocument.createElement(tag);
  el.className = node.slot("root");
  applyStyle(el, node.style);
  if (node.props.header !== undefined) el.setAttribute("scope", node.props.header === "column" ? "col" : "row");
  else el.removeAttribute("scope");
  const span = node.props.span;
  setAttr(el, "colspan", span !== undefined && span !== 1 ? String(span) : undefined);
  place(el, node.children);
  return el;
}

export const domIcon = implement(Icon, drawIcon);
export const domImage = implement(Image, drawImage);
export const domTableRow = implement(TableRow, drawTableRow);
export const domTableCell = implement(TableCell, drawTableCell);

/** `starter.ui@2` bindings for the content kinds whose definitions v2 narrows. */
export const domContentV2Entries: readonly (readonly [DomImplementation, DomImplementation])[] = [
  [domIcon, implement(IconV2, drawIcon as unknown as (n: DomNode<typeof IconV2>, e: Element | undefined) => Element)],
  [
    domImage,
    implement(ImageV2, drawImage as unknown as (n: DomNode<typeof ImageV2>, e: Element | undefined) => Element),
  ],
  [
    domTableRow,
    implement(
      TableRowV2,
      drawTableRow as unknown as (n: DomNode<typeof TableRowV2>, e: Element | undefined) => Element,
    ),
  ],
  [
    domTableCell,
    implement(
      TableCellV2,
      drawTableCell as unknown as (n: DomNode<typeof TableCellV2>, e: Element | undefined) => Element,
    ),
  ],
];

type ChartParts = {
  readonly ticks: HTMLDivElement;
  readonly svg: SVGElement;
  readonly labels: HTMLDivElement;
  readonly legend: HTMLUListElement;
};
const chartParts = new WeakMap<Element, ChartParts>();

type TableParts = {
  caption: HTMLTableCaptionElement | undefined;
  readonly body: HTMLTableSectionElement;
};
const tableParts = new WeakMap<Element, TableParts>();

/** Content primitives for `/dom`: `text`, `hint`, `heading`, `icon`, `image`, `link`, `richText`, `chart`, `table`, `tableRow`, `tableCell`. */
export const domContent: DomImplementation[] = [
  implement(Text, (node, element) => {
    const el = (element as HTMLSpanElement | undefined) ?? node.portal.ownerDocument.createElement("span");
    el.id = node.domId;
    el.className = node.slot("root");
    applyStyle(el, node.style);
    el.textContent = node.props.text;
    return el;
  }),
  implement(Hint, (node, element) => {
    const el = (element as HTMLParagraphElement | undefined) ?? node.portal.ownerDocument.createElement("p");
    el.id = node.domId;
    el.className = node.slot("root");
    applyStyle(el, node.style);
    el.textContent = node.props.text;
    return el;
  }),
  implement(Heading, (node, element) => {
    const tag = `h${node.props.level}`;
    const el =
      element && element.localName === tag
        ? (element as HTMLHeadingElement)
        : node.portal.ownerDocument.createElement(tag);
    el.id = node.domId;
    el.className = node.slot("root");
    applyStyle(el, node.style);
    el.textContent = node.props.text;
    return el;
  }),
  domIcon,
  domImage,
  implement(Link, (node, element) => {
    const doc = node.portal.ownerDocument;
    const el = (element as HTMLAnchorElement | undefined) ?? doc.createElement("a");
    el.href = node.props.href;
    el.className = `${node.slot("root")} starter-link`;
    applyStyle(el, node.style);
    const label = (el.firstElementChild as HTMLSpanElement | null) ?? el.appendChild(doc.createElement("span"));
    label.className = node.slot("label");
    label.textContent = node.props.label;
    return el;
  }),
  implement(RichText, (node, element) => {
    const doc = node.portal.ownerDocument;
    const el = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    el.className = node.slot("root");
    applyStyle(el, node.style);
    const base = node.props.headingLevel ?? 3;
    const blocks: Element[] = [];
    for (const block of parseRichText(node.props.text)) {
      if (block.type === "paragraph") {
        const p = doc.createElement("p");
        p.className = node.slot("paragraph");
        for (const child of block.children) p.append(buildInline(doc, child, node.slot));
        blocks.push(p);
      } else if (block.type === "heading") {
        const h = doc.createElement(`h${Math.min(6, base + block.depth - 1)}`);
        h.className = node.slot("heading");
        for (const child of block.children) h.append(buildInline(doc, child, node.slot));
        blocks.push(h);
      } else {
        const list = doc.createElement(block.ordered ? "ol" : "ul");
        list.className = node.slot("list");
        for (const item of block.items) {
          const li = doc.createElement("li");
          li.className = node.slot("item");
          for (const child of item) li.append(buildInline(doc, child, node.slot));
          list.append(li);
        }
        blocks.push(list);
      }
    }
    el.replaceChildren(...blocks);
    return el;
  }),
  implement(Chart, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    root.className = `${node.slot("root")} starter-chart`;
    applyStyle(root, node.style);
    let parts = chartParts.get(root);
    if (!parts) {
      const area = doc.createElement("div");
      area.className = "starter-chart-area";
      const ticks = doc.createElement("div");
      ticks.setAttribute("aria-hidden", "true");
      const svg = svgEl(doc, "svg", { role: "img", viewBox: "0 0 100 100", preserveAspectRatio: "none" });
      const labels = doc.createElement("div");
      labels.setAttribute("aria-hidden", "true");
      area.append(ticks, svg, labels);
      const legend = doc.createElement("ul");
      legend.setAttribute("aria-hidden", "true");
      root.append(area, legend);
      parts = { ticks, svg, labels, legend };
      chartParts.set(root, parts);
    }
    const { labels, series } = node.props;
    const count = labels.length;
    const { ticks, y } = scale(series.flatMap((s) => s.values.slice(0, count)));
    const band = count ? 100 / count : 0;
    const width = (band * 0.8) / series.length;
    const summary = [node.props.summary, describeChart(labels, series)].filter(Boolean).join(" ");
    const paint = (n: number) => node.slot(seriesSlots[n] ?? "series4");

    parts.ticks.className = `${node.slot("axis")} starter-chart-ticks`;
    parts.ticks.replaceChildren(
      ...ticks.map((tick) => {
        const span = doc.createElement("span");
        span.style.insetBlockStart = `${y(tick)}%`;
        span.textContent = String(tick);
        return span;
      }),
    );

    parts.svg.setAttribute("class", node.slot("plot"));
    parts.svg.setAttribute("aria-label", node.props.label);
    const title = svgEl(doc, "title");
    title.textContent = node.props.label;
    const desc = svgEl(doc, "desc");
    desc.textContent = summary;
    const grid = svgEl(doc, "g", { class: node.slot("gridline"), stroke: "currentColor" });
    for (const tick of ticks) {
      grid.append(
        svgEl(doc, "line", { x1: 0, x2: 100, y1: y(tick), y2: y(tick), "vector-effect": "non-scaling-stroke" }),
      );
    }
    const groups = series.map((s: Series, n: number) => {
      if (node.props.type === "bar") {
        const g = svgEl(doc, "g", { class: paint(n), fill: "currentColor" });
        for (let i = 0; i < Math.min(s.values.length, count); i++) {
          const value = s.values[i] ?? 0;
          g.append(
            svgEl(doc, "rect", {
              x: i * band + band * 0.1 + n * width,
              y: Math.min(y(value), y(0)),
              width,
              height: Math.abs(y(value) - y(0)),
            }),
          );
        }
        return g;
      }
      const g = svgEl(doc, "g", { class: paint(n), fill: "none", stroke: "currentColor" });
      const points = s.values
        .slice(0, count)
        .map((value, i) => `${i * band + band / 2},${y(value)}`)
        .join(" ");
      g.append(svgEl(doc, "polyline", { "stroke-width": 2, "vector-effect": "non-scaling-stroke", points }));
      return g;
    });
    parts.svg.replaceChildren(title, desc, grid, ...groups);

    parts.labels.className = `${node.slot("axis")} starter-chart-labels`;
    parts.labels.replaceChildren(
      ...labels.map((label) => {
        const span = doc.createElement("span");
        span.textContent = label;
        return span;
      }),
    );

    parts.legend.className = `${node.slot("legend")} starter-chart-legend`;
    parts.legend.replaceChildren(
      ...series.map((s, n) => {
        const li = doc.createElement("li");
        const swatch = doc.createElement("span");
        swatch.className = `${paint(n)} starter-swatch`;
        li.append(swatch, doc.createTextNode(s.name));
        return li;
      }),
    );
    return root;
  }),
  implement(Table, (node, element) => {
    const doc = node.portal.ownerDocument;
    const el = (element as HTMLTableElement | undefined) ?? doc.createElement("table");
    el.className = node.slot("root");
    applyStyle(el, node.style);
    el.setAttribute("aria-label", node.props.label);
    let parts = tableParts.get(el);
    if (!parts) {
      const body = doc.createElement("tbody");
      el.append(body);
      parts = { caption: undefined, body };
      tableParts.set(el, parts);
    }
    if (node.props.caption !== undefined) {
      if (!parts.caption) {
        parts.caption = doc.createElement("caption");
        el.insertBefore(parts.caption, parts.body);
      }
      parts.caption.className = node.slot("caption");
      parts.caption.textContent = node.props.caption;
    } else if (parts.caption) {
      parts.caption.remove();
      parts.caption = undefined;
    }
    place(parts.body, node.children);
    return el;
  }),
  domTableRow,
  domTableCell,
];
