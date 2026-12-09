import { valueVar } from "@arnilo/liveframe/css";
import {
  applePlatform,
  childKey,
  type Describe,
  type DragNode,
  dragSource,
  dropTarget,
  reorderable,
} from "@arnilo/liveframe/dom";
import { type Implementation, type ImplementationProps, implement } from "@arnilo/liveframe/react";
import { ariaKeyShortcuts, type ShortcutEntry } from "@arnilo/liveframe/surface";
import {
  type CSSProperties,
  createElement,
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import * as Aria from "react-aria-components";
import { content, TableCellView, TableRowView, tableCell, tableRow } from "./content.tsx";
import { controls, RadioView, radio } from "./controls.tsx";
import { dataTable } from "./data-table.tsx";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  Disclosure,
  Grid,
  Heading,
  Hint,
  Icon,
  Image,
  Inline,
  Link,
  Menu,
  MenuItem,
  Popover,
  Scroll,
  Select,
  Separator,
  Stack,
  Switch,
  Tab,
  Tabs,
  Text,
  TextField,
  Tooltip,
} from "./ui.definitions.gen.ts";
import {
  Button as ButtonV2,
  Icon as IconV2,
  Image as ImageV2,
  MenuItem as MenuItemV2,
  Radio as RadioV2,
  TableCell as TableCellV2,
  TableRow as TableRowV2,
} from "./ui.v2.definitions.gen.ts";
import { useValue } from "./use-value.ts";

const tags = {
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
const roles = { group: "group", status: "status", alert: "alert" } as const;
type Semantics = keyof typeof tags;

// `semantics` picks the element; without one a layout primitive stays a plain div. It carries the node's `domId`, so a
// shortcut or a reorderable parent can find it.
function layout(
  props: { semantics?: Semantics | undefined; label?: string | undefined },
  className: string,
  style: CSSProperties,
  children: ReactNode,
  extra: { readonly id?: string; readonly ref?: RefObject<HTMLElement | null>; readonly tabIndex?: number } = {},
) {
  const { semantics, label } = props;
  return createElement(
    semantics ? tags[semantics] : "div",
    {
      ...extra,
      className,
      style,
      ...(semantics && semantics in roles ? { role: roles[semantics as keyof typeof roles] } : {}),
      ...(label ? { "aria-label": label } : {}),
      ...(semantics === "form" ? { onSubmit: (event: FormEvent) => event.preventDefault() } : {}),
    },
    children,
  );
}

/** What the starter says at each step of a drag; the library ships no announcement text (spec §11). */
const describeDrag: Describe = (step) => {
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

/** The drag helpers' view of the latest props: one object per mount, so a listener added once stays right. */
function useDragNode(input: ImplementationProps): DragNode {
  const latest = useRef(input);
  latest.current = input;
  return useMemo(
    () => ({
      get domId() {
        return latest.current.domId;
      },
      get emit() {
        return latest.current.emit;
      },
      get announce() {
        return latest.current.announce;
      },
      get drag() {
        return latest.current.drag;
      },
      get drop() {
        return latest.current.drop;
      },
    }),
    [],
  );
}

/** Makes the element a drag source when the node carries `drag`, and a drop target when it carries `drop`. */
function useDragAndDrop(element: RefObject<HTMLElement | null>, input: ImplementationProps): void {
  const node = useDragNode(input);
  const source = input.drag !== undefined;
  const target = input.drop !== undefined;
  useEffect(() => {
    const current = element.current;
    if (!current) return;
    const stops = [
      source ? dragSource(current, { node, describe: describeDrag }) : undefined,
      target ? dropTarget(current, { node }) : undefined,
    ];
    return () => {
      for (const stop of stops) stop?.();
    };
  }, [element, node, source, target]);
}

/**
 * Makes the children reorderable when the node offers `onReorder`. Each child is found by its `domId` and made
 * focusable, so a child kind that does not put its `domId` on its element cannot be moved.
 */
function useReorder(element: RefObject<HTMLElement | null>, input: ImplementationProps): void {
  const node = useDragNode(input);
  const reorder = input.events.onReorder !== undefined;
  const ids = input.items.map((item) => item.id).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: Set up again when the children change, for `touch-action`.
  useEffect(() => {
    const current = element.current;
    if (!reorder || !current) return;
    const root = current.getRootNode() as Document | ShadowRoot;
    const items = () =>
      input.items.flatMap((item) => {
        const found = root.getElementById(item.domId);
        const key = childKey(item.id);
        return found instanceof HTMLElement && current.contains(found) && key !== undefined
          ? [{ key, element: found }]
          : [];
      });
    for (const item of items()) if (item.element.tabIndex < 0) item.element.tabIndex = 0;
    return reorderable(current, { node, event: "onReorder", items, describe: describeDrag });
  }, [element, node, reorder, ids]);
}

function BoxView(input: ImplementationProps<typeof Box>) {
  const { props, slot, style, children, domId } = input;
  const element = useRef<HTMLElement>(null);
  useDragAndDrop(element, input as unknown as ImplementationProps);
  return layout(
    props,
    slot("root"),
    style,
    <>
      {/* Drawn only by the callout variant's CSS. */}
      <span aria-hidden="true" className={slot("rail")} />
      {children}
    </>,
    { id: domId, ref: element, ...(input.drag ? { tabIndex: 0 } : {}) },
  );
}

function StackView(input: ImplementationProps<typeof Stack>) {
  const { props, slot, style, children, domId } = input;
  const element = useRef<HTMLElement>(null);
  useDragAndDrop(element, input as unknown as ImplementationProps);
  useReorder(element, input as unknown as ImplementationProps);
  return layout(props, slot("root"), style, children, {
    id: domId,
    ref: element,
    ...(input.drag ? { tabIndex: 0 } : {}),
  });
}

// A small generic glyph set. Replace it with your icon registry. `starter.ui@2` declares exactly these names in
// `vocabulary.icons`, so the `◇` fallback is reachable only through `starter.ui@1`, whose icon names are any string.
const glyphs: Record<string, string> = {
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
const glyph = (name: string) => glyphs[name] ?? "◇";
const iconGlyph = (name: string | undefined, className: string) =>
  name ? (
    <span aria-hidden="true" className={className} data-icon={name}>
      {glyph(name)}
    </span>
  ) : null;

/**
 * A scrolling region. With `itemCount` and `itemSize` it windows a long collection of fixed-size rows: its children are
 * the drawn slice starting at `itemStart`, block padding inside the viewport reserves the rows before and after it, and
 * `onRange` reports the visible rows when they come within `step` rows of the slice's edge. Lengths come from the
 * design value `itemSize` names, so the tree carries no pixel value (law 3).
 */
function ScrollView({ props, slot, style, children, items, emit, events }: ImplementationProps<typeof Scroll>) {
  const viewport = useRef<HTMLElement>(null);
  const size = props.itemCount === undefined ? undefined : props.itemSize;
  const count = props.itemCount ?? 0;
  const start = Math.min(props.itemStart ?? 0, count);
  const slice = { start, drawn: items.length, count, step: props.step ?? 20, size, emit, bound: !!events.onRange };
  const latest = useRef(slice);
  latest.current = slice;
  const windowed = size !== undefined;

  useEffect(() => {
    const element = viewport.current;
    if (!windowed || !element) return;
    let frame = 0;
    let reported = "";
    const check = () => {
      frame = 0;
      const { start, drawn, count, step, size, emit, bound } = latest.current;
      // Read on every check, so a design-system switch that changes the row size takes effect at once.
      const row = size ? Number.parseFloat(getComputedStyle(element).getPropertyValue(valueVar(size))) : 0;
      if (!bound || !(row > 0)) return;
      const first = Math.min(count, Math.floor(element.scrollTop / row));
      const end = Math.min(count, Math.ceil((element.scrollTop + element.clientHeight) / row));
      const near = (start > 0 && first < start + step) || (start + drawn < count && end > start + drawn - step);
      const range = `${first}:${end}`;
      if (!near || range === reported) return;
      reported = range;
      emit("onRange", { start: first, end });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    element.addEventListener("scroll", schedule, { passive: true });
    schedule();
    return () => {
      element.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [windowed]);

  const reserve = (rows: number) => `calc(${rows} * var(${valueVar(size ?? "")}))`;
  return (
    <div className={slot("root")} style={style}>
      <section
        ref={viewport}
        aria-label={props.label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users must be able to focus and scroll this named region.
        tabIndex={0}
        className={slot("viewport")}
        style={{
          overflowX: props.axis === "vertical" ? "hidden" : "auto",
          overflowY: props.axis === "horizontal" ? "hidden" : "auto",
          // The padding replaces removed rows exactly, so the engine's own scroll anchoring would correct twice.
          ...(windowed ? { overflowAnchor: "none" } : {}),
        }}
      >
        {windowed ? (
          // An inner block holds the padding: on the viewport, `border-box` sizing would let it override the height cap.
          <div
            style={{
              paddingBlockStart: reserve(start),
              paddingBlockEnd: reserve(Math.max(0, count - start - items.length)),
            }}
          >
            {children}
          </div>
        ) : (
          children
        )}
      </section>
    </div>
  );
}

const ImageView = ({ props, slot, style }: ImplementationProps<typeof Image>) => (
  <img src={props.src} alt={props.alt} className={slot("root")} style={style} />
);
const image = implement(Image, ImageView);

const IconView = ({ props, slot, style }: ImplementationProps<typeof Icon>) => (
  <span
    role="img"
    aria-label={props.label}
    aria-hidden={!props.label || undefined}
    className={slot("root")}
    style={style}
    data-icon={props.name}
  >
    {glyph(props.name)}
  </span>
);
const icon = implement(Icon, IconView);

const subscribeNever = () => () => {};
/**
 * Whether `mod` reads as Command (an Apple platform) in `aria-keyshortcuts`: the server and hydration write Control,
 * and the client corrects it after hydrating.
 */
const useApple = () => useSyncExternalStore(subscribeNever, applePlatform, () => false);
/** A node's shortcuts as `aria-keyshortcuts`. */
const useKeyShortcuts = (keys: readonly ShortcutEntry[]) => ariaKeyShortcuts(keys, { apple: useApple() });

const ButtonView = ({ props, slot, style, emit, domId, keys }: ImplementationProps<typeof Button>) => (
  <Aria.Button
    id={domId}
    aria-keyshortcuts={useKeyShortcuts(keys)}
    isDisabled={props.disabled ?? false}
    {...(props.current ? { "aria-current": "true" as const } : {})}
    {...(props.pressed === undefined ? {} : { "aria-pressed": props.pressed })}
    // A class that does not move with the variant or tone: the primitive CSS reads the `sheen` extension here.
    className={`${slot("root")} starter-button`}
    style={style}
    onPress={() => emit("onPress")}
  >
    {iconGlyph(props.icon, slot("icon"))}
    <span className={slot("label")}>{props.label}</span>
  </Aria.Button>
);
const button = implement(Button, ButtonView);

// Drawn by its `menu`, which reads the item's props, slots and events; this binding satisfies the registry.
const MenuItemView = ({ props, slot, style, emit, keys }: ImplementationProps<typeof MenuItem>) => (
  <Aria.MenuItem
    textValue={props.label}
    aria-keyshortcuts={useKeyShortcuts(keys)}
    className={slot("root")}
    style={style}
    isDisabled={props.disabled ?? false}
    onAction={() => emit("onPress")}
  >
    {iconGlyph(props.icon, slot("icon"))}
    <span className={slot("label")}>{props.label}</span>
  </Aria.MenuItem>
);
const menuItem = implement(MenuItem, MenuItemView);

/** One React implementation for every primitive of the starter catalog, built on React Aria Components. */
export const implementations: Implementation[] = [
  implement(Box, BoxView),
  implement(Stack, StackView),
  implement(Inline, ({ props, slot, style, children, domId }) =>
    layout(props, slot("root"), style, children, { id: domId }),
  ),
  implement(Grid, ({ props, slot, style, children, domId }) =>
    layout(props, slot("root"), style, children, { id: domId }),
  ),
  implement(Scroll, ScrollView),
  implement(Separator, ({ props, slot, style }) => (
    <Aria.Separator orientation={props.orientation ?? "horizontal"} className={slot("root")} style={style} />
  )),
  implement(Text, ({ props, slot, style, domId }) => (
    <span id={domId} className={slot("root")} style={style}>
      {props.text}
    </span>
  )),
  implement(Hint, ({ props, slot, style, domId }) => (
    <p id={domId} className={slot("root")} style={style}>
      {props.text}
    </p>
  )),
  implement(Heading, ({ props, slot, style, domId }) =>
    createElement(`h${props.level}`, { id: domId, className: slot("root"), style }, props.text),
  ),
  icon,
  image,
  implement(Link, ({ props, slot, style }) => (
    <Aria.Link href={props.href} className={`${slot("root")} starter-link`} style={style}>
      <span className={slot("label")}>{props.label}</span>
    </Aria.Link>
  )),
  button,
  implement(TextField, function TextFieldImplementation({ props, slot, style, emit, domId }) {
    const [value, setValue] = useValue(props.value ?? "");
    const input = {
      id: domId,
      className: slot("input"),
      ...(props.placeholder === undefined ? {} : { placeholder: props.placeholder }),
      onBlur: () => emit("onChange", value),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          (!props.multiline || event.ctrlKey || event.metaKey)
        ) {
          emit("onChange", value);
          emit("onCommit", value);
        }
      },
    };
    return (
      <Aria.TextField
        className={slot("root")}
        style={style}
        value={value}
        // Bounds count code points, as the validator does, not UTF-16 units.
        onChange={(next) => {
          if (props.maxLength === undefined || Array.from(next).length <= props.maxLength) setValue(next);
        }}
        isDisabled={props.disabled ?? false}
        isReadOnly={props.readOnly ?? false}
        {...(props.describedBy === undefined ? {} : { "aria-describedby": props.describedBy })}
      >
        <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
        {props.multiline ? <Aria.TextArea {...input} /> : <Aria.Input {...input} />}
      </Aria.TextField>
    );
  }),
  implement(
    Select,
    function SelectImplementation({ props, slot, style, emit, portal }) {
      const [value, setValue] = useValue<string | null>(props.value ?? null);
      return (
        <Aria.Select
          aria-label={props.label}
          className={slot("root")}
          style={style}
          selectedKey={value}
          isDisabled={props.disabled ?? false}
          onSelectionChange={(key) => {
            const next = key === null ? null : String(key);
            setValue(next);
            if (next !== null) emit("onChange", next);
          }}
        >
          <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
          <Aria.Button className={slot("trigger")}>
            <Aria.SelectValue />
          </Aria.Button>
          <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})}>
            <Aria.ListBox className={slot("list")} items={props.options}>
              {(option) => (
                <Aria.ListBoxItem
                  id={option.value}
                  textValue={option.label}
                  isDisabled={option.disabled ?? false}
                  className={slot("option")}
                >
                  {option.label}
                </Aria.ListBoxItem>
              )}
            </Aria.ListBox>
          </Aria.Popover>
        </Aria.Select>
      );
    },
    { portal: true },
  ),
  implement(Checkbox, function CheckboxImplementation({ props, slot, style, emit }) {
    const [value, setValue] = useValue(props.checked ?? false);
    return (
      <Aria.Checkbox
        className={slot("root")}
        style={style}
        isSelected={value}
        isDisabled={props.disabled ?? false}
        onChange={(checked) => {
          setValue(checked);
          emit("onChange", checked);
        }}
      >
        {({ isSelected }) => (
          <>
            <span aria-hidden="true" className={slot("indicator")}>
              {isSelected ? glyph("check") : ""}
            </span>
            <span className={slot("label")}>{props.label}</span>
          </>
        )}
      </Aria.Checkbox>
    );
  }),
  implement(Switch, function SwitchImplementation({ props, slot, style, emit }) {
    const [value, setValue] = useValue(props.checked ?? false);
    return (
      <Aria.Switch
        className={slot("root")}
        style={style}
        isSelected={value}
        isDisabled={props.disabled ?? false}
        onChange={(checked) => {
          setValue(checked);
          emit("onChange", checked);
        }}
      >
        <span aria-hidden="true" className={slot("track")}>
          <span className={slot("thumb")} />
        </span>
        <span className={slot("label")}>{props.label}</span>
      </Aria.Switch>
    );
  }),
  implement(
    Menu,
    function MenuImplementation({ props, slot, style, items, portal }) {
      const apple = useApple();
      return (
        <div className={slot("root")} style={style}>
          <Aria.MenuTrigger>
            <Aria.Button className={slot("trigger")} isDisabled={props.disabled ?? false}>
              {props.label}
            </Aria.Button>
            <Aria.Popover
              {...(portal ? { UNSTABLE_portalContainer: portal } : {})}
              className={slot("content")}
              data-open=""
            >
              <Aria.Menu aria-label={props.label} items={items}>
                {(node) => (
                  <Aria.MenuItem
                    id={node.id}
                    textValue={String(node.props.label)}
                    isDisabled={node.props.disabled === true}
                    className={node.slot("root")}
                    style={node.style}
                    aria-keyshortcuts={ariaKeyShortcuts(node.keys, { apple })}
                    onAction={() => node.emit("onPress")}
                  >
                    {iconGlyph(typeof node.props.icon === "string" ? node.props.icon : undefined, node.slot("icon"))}
                    <span className={node.slot("label")}>{String(node.props.label)}</span>
                  </Aria.MenuItem>
                )}
              </Aria.Menu>
            </Aria.Popover>
          </Aria.MenuTrigger>
        </div>
      );
    },
    { portal: true },
  ),
  menuItem,
  implement(
    Popover,
    ({ props, slot, style, children, portal }) => (
      <div className={slot("root")} style={style}>
        <Aria.DialogTrigger>
          <Aria.Button className={slot("trigger")}>{props.label}</Aria.Button>
          <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})} className={slot("content")}>
            <Aria.Dialog aria-label={props.label}>{children}</Aria.Dialog>
          </Aria.Popover>
        </Aria.DialogTrigger>
      </div>
    ),
    { portal: true },
  ),
  implement(
    Dialog,
    function DialogImplementation({ props, slot, style, children, emit, portal }) {
      const [open, setOpen] = useValue(props.open ?? false);
      return (
        <div className={slot("root")} style={style}>
          {/* A modal that mounts before the scoped portal exists is hidden by the later mount and never dismissed,
            so an already-open dialog waits for the portal. */}
          <Aria.ModalOverlay
            {...(portal ? { UNSTABLE_portalContainer: portal } : {})}
            isOpen={open && portal !== undefined}
            isDismissable
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) emit("onClose");
            }}
            className={slot("backdrop")}
          >
            <Aria.Modal>
              <Aria.Dialog className={slot("content")} aria-label={props.label}>
                <Aria.Heading slot="title" className={slot("title")}>
                  {props.label}
                </Aria.Heading>
                {children}
                <Aria.Button slot="close" className={slot("close")}>
                  Close
                </Aria.Button>
              </Aria.Dialog>
            </Aria.Modal>
          </Aria.ModalOverlay>
        </div>
      );
    },
    { portal: true },
  ),
  implement(
    Tooltip,
    ({ props, slot, style, children, portal }) => (
      <span className={slot("root")} style={style}>
        <Aria.TooltipTrigger>
          <Aria.Focusable>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Non-interactive tooltip content needs a keyboard focus target. */}
            <span tabIndex={0} className={slot("trigger")}>
              {children}
            </span>
          </Aria.Focusable>
          <Aria.Tooltip {...(portal ? { UNSTABLE_portalContainer: portal } : {})} className={slot("content")}>
            {props.text}
          </Aria.Tooltip>
        </Aria.TooltipTrigger>
      </span>
    ),
    { portal: true },
  ),
  implement(Tabs, function TabsImplementation({ props, slot, style, items, emit }) {
    const [value, setValue] = useValue(props.value ?? String(items[0]?.props.value));
    return (
      <Aria.Tabs
        className={slot("root")}
        style={style}
        selectedKey={value}
        onSelectionChange={(key) => {
          setValue(String(key));
          emit("onChange", String(key));
        }}
      >
        <Aria.TabList aria-label={props.label} className={slot("list")} items={items}>
          {(node) => (
            <Aria.Tab
              id={String(node.props.value)}
              isDisabled={node.props.disabled === true}
              className={node.slot("root")}
              style={node.style}
            >
              <span className={node.slot("label")}>{String(node.props.label)}</span>
              {typeof node.props.count === "string" ? (
                <span className={node.slot("count")}>{node.props.count}</span>
              ) : null}
            </Aria.Tab>
          )}
        </Aria.TabList>
        {items.map((node) => (
          <Aria.TabPanel
            key={node.id}
            id={String(node.props.value)}
            className={`${slot("panel")} ${node.slot("panel")}`}
          >
            {node.children}
          </Aria.TabPanel>
        ))}
      </Aria.Tabs>
    );
  }),
  implement(Disclosure, ({ props, slot, style, children, emit }) => (
    // The browser owns the open attribute; a supplied `open` only changes it when the host value changes.
    <details
      {...(props.open === undefined ? {} : { open: props.open })}
      className={slot("root")}
      style={style}
      onToggle={(event) => emit("onToggle", event.currentTarget.open)}
    >
      <summary className={slot("summary")}>{props.label}</summary>
      <div className={slot("panel")}>{children}</div>
    </details>
  )),
  // Drawn by its `tabs`, like `menuItem`.
  implement(Tab, ({ props, slot, style }) => (
    <Aria.Tab id={props.value} isDisabled={props.disabled ?? false} className={slot("root")} style={style}>
      <span className={slot("label")}>{props.label}</span>
      {props.count === undefined ? null : <span className={slot("count")}>{props.count}</span>}
    </Aria.Tab>
  )),
  ...controls,
  ...content,
  dataTable,
];

/** `starter.ui@1`'s implementations whose definitions `starter.ui@2` narrows, each with its `@2` binding. */
const narrowed = new Map<Implementation, Implementation>([
  [image, implement(ImageV2, ImageView)],
  [icon, implement(IconV2, IconView)],
  [button, implement(ButtonV2, ButtonView)],
  [menuItem, implement(MenuItemV2, MenuItemView)],
  [radio, implement(RadioV2, RadioView)],
  [tableRow, implement(TableRowV2, TableRowView)],
  [tableCell, implement(TableCellV2, TableCellView)],
]);

/** The same components bound to `starter.ui@2`: only the kinds whose definitions it narrows are rebound. */
export const implementationsV2: Implementation[] = implementations.map((entry) => narrowed.get(entry) ?? entry);
