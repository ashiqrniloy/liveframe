import type { Page } from "playwright";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { createPortal } from "react-dom";
import { childKey, type DragNode, dragSource, dropTarget, openOverlay, reorderable } from "../../dom/index.ts";
import {
  type Definition,
  type IntentOrigin,
  type Json,
  type Result,
  type UiNode,
  type UiTree,
  validateDesignSystem,
  validateTheme,
} from "../../index.ts";
import { type ImplementationProps, implement } from "../../react/index.ts";
import {
  allButTwo,
  archiveAction,
  attachAction,
  attachmentsResource,
  catalog,
  conformanceCapabilities,
  conformanceCatalog,
  fileAction,
  firstPage,
  manifest,
  moveAction,
  removeAction,
  rowsHandle,
  savedWidth,
  widened,
  withPagedList,
} from "./conformance-intents.ts";
import { formTree } from "./object-events.ts";
import { ObjectForm } from "./object-form.tsx";
import certifiedSystem from "./proof/certified.design-system.json" with { type: "json" };
import certifiedTheme from "./proof/certified.theme.json" with { type: "json" };
import rackSystem from "./proof/rack.design-system.json" with { type: "json" };
import rackTheme from "./proof/rack.theme.json" with { type: "json" };
import { tree } from "./react-surface.tsx";

const ThemeContext = createContext("");
/** What the `forward-local` subject sends to the host: the `setLocal` intents its buttons raise. */
export const forwarded: { intent: unknown; origin: IntentOrigin }[] = [];
/** The `stale-children` subject: a stack that keeps drawing children the renderer removed. */
function StaleChildren({ items }: { items: readonly { id: string; render(): ReactNode }[] }) {
  const seen = useRef(new Map<string, ReactNode>());
  for (const item of items) seen.current.set(item.id, item.render());
  return [...seen.current].map(([id, element]) => <div key={id}>{element}</div>);
}
/** The `helper` subject: a dialog on `openOverlay` and no behaviour library, kept mounted until its exit ends. */
function HelperDialog({
  input,
  open,
  setOpen,
}: {
  input: ImplementationProps & { readonly portal?: HTMLElement | undefined };
  open: boolean;
  setOpen(open: boolean): void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [exiting, setExiting] = useState(false);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    setExiting(!open);
  }
  useLayoutEffect(() => {
    if (!open || !input.portal || !layer.current) return;
    const overlay = openOverlay(layer.current, {
      initialFocus: dialog.current ?? undefined,
      onDismiss: () => setOpen(false),
    });
    return () => void overlay.close().then(() => setExiting(false));
  }, [open, setOpen, input.portal]);
  return (
    <div className={input.slot("root")} style={input.style}>
      {(open || exiting) &&
        input.portal &&
        createPortal(
          <div ref={layer} className={input.slot("backdrop")}>
            <div ref={dialog} role="dialog" tabIndex={-1} aria-label={String(input.props.label)}>
              Overlay content{input.children}
            </div>
          </div>,
          input.portal,
        )}
    </div>
  );
}
/** The stored `width`, drawn as an attribute the view fixture reads. */
function viewWidth(view: ImplementationProps["view"]): string | undefined {
  const width = (view?.value as { width?: unknown } | undefined)?.width;
  return width === undefined ? undefined : String(width);
}
/** Reads a page of its `rows` handle when drawn, and another on `Load more`; draws each row's `title`. */
function PagedList(input: ImplementationProps) {
  const [rows, setRows] = useState<readonly Json[]>([]);
  const reader = input.resource("rows");
  const cursor = useRef<string | undefined>(undefined);
  const load = useCallback(() => {
    reader.read({ ...(cursor.current ? { cursor: cursor.current } : {}), limit: 20 }).then(
      (page) => {
        cursor.current = page.next;
        setRows((drawn) => [...drawn, ...page.rows]);
      },
      () => {},
    );
  }, [reader]);
  useEffect(load, [load]);
  return (
    <div className={input.slot("root")} style={input.style} data-width={viewWidth(input.view)}>
      <ul aria-label={String(input.props.label)}>
        {rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: The fixture's pages repeat their rows.
          <li key={i}>{String((row as { title?: unknown }).title)}</li>
        ))}
      </ul>
      <button type="button" onClick={load}>
        Load more
      </button>
      <button type="button" onClick={() => input.view?.set(widened)}>
        Widen
      </button>
    </div>
  );
}
/** Uploads a small text file through the app's uploader on `Upload`, then raises `onUpload` with its handle. */
function FilePicker(input: ImplementationProps) {
  const upload = () =>
    input.upload(new Blob(["conformance"], { type: "text/plain" }), { resource: attachmentsResource }).then(
      (handle) => input.emit("onUpload", handle),
      () => {},
    );
  return (
    <div className={input.slot("root")} style={input.style}>
      <button type="button" onClick={upload}>
        Upload
      </button>
    </div>
  );
}
/** The drag helpers' view of the latest props, so a listener added once raises through the current node. */
function latestNode(latest: { readonly current: ImplementationProps }): DragNode {
  return {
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
  };
}
const quiet = () => undefined;
/** A stack whose children reorder: each drawn in a focusable item. `no-reorder` draws them but never moves one. */
function Sortable({ input, mode }: { input: ImplementationProps; mode: string }) {
  const list = useRef<HTMLDivElement>(null);
  const latest = useRef(input);
  latest.current = input;
  const keys = input.items.map((item) => item.id).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: The helper reads the items when a drag starts; it is set up again when they change.
  useEffect(() => {
    const root = list.current;
    if (mode === "no-reorder" || !root) return;
    return reorderable(root, {
      node: latestNode(latest),
      event: "onReorder",
      items: () =>
        [...root.querySelectorAll<HTMLElement>(":scope > [data-reorder-item]")].map((element) => ({
          key: element.dataset.key ?? "",
          element,
        })),
      describe: quiet,
    });
  }, [keys, mode]);
  return (
    <div ref={list} className={input.slot("root")} style={input.style}>
      {input.items.map((item) => (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: A reorderable item takes focus: Space lifts it (spec §11).
        <div key={item.id} data-reorder-item="" data-key={childKey(item.id)} tabIndex={0}>
          {item.render()}
        </div>
      ))}
    </div>
  );
}
/** A node that is a drag source, a drop target or both. */
function DragBox({ input }: { input: ImplementationProps }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(input);
  latest.current = input;
  const source = input.drag !== undefined;
  const target = input.drop !== undefined;
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const node = latestNode(latest);
    const stops = [
      source ? dragSource(element, { node, describe: quiet }) : undefined,
      target ? dropTarget(element, { node }) : undefined,
    ];
    return () => {
      for (const stop of stops) stop?.();
    };
  }, [source, target]);
  return (
    <div
      ref={box}
      className={input.slot("root")}
      style={input.style}
      tabIndex={source ? 0 : undefined}
      data-drag-source={source ? "" : undefined}
      data-drop-target={target ? "" : undefined}
    >
      {input.children}
      {input.props.text as string | undefined}
    </div>
  );
}
/** The `shorthand` subject's style: `padding` and `paddingTop` in place of the four longhands. */
function shorthand(style: ImplementationProps["style"]): ImplementationProps["style"] {
  const { paddingBlockStart, paddingBlockEnd: _end, paddingInlineStart, paddingInlineEnd: _last, ...rest } = style;
  return {
    ...rest,
    ...(paddingInlineStart === undefined ? {} : { padding: paddingInlineStart }),
    ...(paddingBlockStart === undefined ? {} : { paddingTop: paddingBlockStart }),
  };
}
export function implementations(mode = "") {
  return conformanceCatalog(mode !== "no-rate").definitions.map((definition) => {
    // biome-ignore lint/correctness/noComponentHookFactories: Test bindings are created once before mounting.
    function Primitive(input: ImplementationProps & { readonly portal?: HTMLElement | undefined }) {
      const [draft, setDraft] = useState(String(input.props.value ?? ""));
      const [open, setOpen] = useState(Boolean(input.props.open));
      useEffect(() => setOpen(Boolean(input.props.open)), [input.props.open]);
      const [theme, setTheme] = useState("");
      const context = useContext(ThemeContext);
      useEffect(() => {
        if (mode !== "context" || definition.kind !== "stack") return;
        const observer = new MutationObserver(() =>
          setTheme(document.querySelector("[data-lf-theme]")?.getAttribute("data-lf-theme") ?? ""),
        );
        observer.observe(document.body, {
          subtree: true,
          attributes: true,
          attributeFilter: ["data-lf-theme", "data-lf-ds"],
        });
        return () => observer.disconnect();
      }, []);
      if (definition.kind === "stack" && input.props.semantics === "form") return <ObjectForm {...input} />;
      if (definition.kind === "stack" && input.events.onReorder) return <Sortable input={input} mode={mode} />;
      if (input.drag || input.drop) return <DragBox input={input} />;
      if (definition.kind === "pagedList") return <PagedList {...input} />;
      if (definition.kind === "filePicker") return <FilePicker {...input} />;
      if (definition.kind === "textField")
        return (
          <input
            id={mode === "no-dom-id" ? undefined : input.domId}
            aria-label={String(input.props.label)}
            value={draft}
            maxLength={mode === "utf16" ? Number(input.props.maxLength) : undefined}
            onChange={(e) => {
              if (
                input.props.maxLength === undefined ||
                Array.from(e.target.value).length <= Number(input.props.maxLength)
              ) {
                setDraft(e.target.value);
                if (mode === "live-change") input.emit("onChange", e.target.value);
              }
            }}
            onBlur={() => {
              if (mode !== "live-change") input.emit("onChange", mode === "text-intent" ? "wrong" : draft);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") input.emit("onCommit", e.currentTarget.value);
            }}
            className={input.slot("root")}
            style={input.style}
          />
        );
      // `server-portal`: a mutant that draws its portal content into the server's markup.
      if (definition.kind === "dialog" && mode === "server-portal" && typeof document === "undefined")
        return (
          <div className={input.slot("root")} style={input.style}>
            <div role="dialog">Overlay content</div>
          </div>
        );
      if (definition.kind === "dialog" && mode === "helper")
        return <HelperDialog input={input} open={open} setOpen={setOpen} />;
      if (definition.kind === "dialog")
        return (
          <div className={input.slot("root")} style={input.style}>
            {mode === "nonmodal" ? (
              open && (
                <div
                  role="dialog"
                  tabIndex={-1}
                  aria-label={String(input.props.label)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(false);
                  }}
                >
                  Overlay content{input.children}
                </div>
              )
            ) : mode === "instant-exit" && !open ? null : (
              <ModalOverlay
                {...(mode === "scope"
                  ? { UNSTABLE_portalContainer: document.body }
                  : input.portal
                    ? { UNSTABLE_portalContainer: input.portal }
                    : {})}
                isOpen={open}
                onOpenChange={setOpen}
                className={input.slot("backdrop")}
              >
                <Modal>
                  <Dialog aria-label={String(input.props.label)}>Overlay content{input.children}</Dialog>
                </Modal>
              </ModalOverlay>
            )}
          </div>
        );
      if (definition.kind === "button")
        return (
          <button
            type="button"
            id={mode === "no-key-id" ? undefined : input.domId}
            className={mode === "parts-no-class" ? undefined : input.slot("root")}
            style={input.style}
            data-context={context}
            data-selected={mode !== "selected" && input.props.pressed ? "" : undefined}
            onClick={() => {
              if (mode === "forward-local" && input.events.onPress?.type === "setLocal")
                forwarded.push({
                  intent: { type: "setLocal", label: input.props.label },
                  origin: { surfaceId: "local", revision: 1, nodeId: input.domId, event: "onPress" },
                });
              if (input.events.onSelectionChange) input.emit("onSelectionChange", allButTwo);
              else
                input.emit(mode === "undeclared" ? "missing" : "onPress", mode === "wrong-value" ? "bad" : undefined);
            }}
          >
            {String(input.props.label)}
            {mode === "hydration" && typeof window !== "undefined" ? " client" : ""}
          </button>
        );
      return (
        <ThemeContext value={theme}>
          <div className={input.slot("root")} style={mode === "shorthand" ? shorthand(input.style) : input.style}>
            {definition.kind === "stack" && mode === "stale-children" ? (
              <StaleChildren items={input.items} />
            ) : definition.kind === "stack" && mode === "index" ? (
              input.items.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Deliberately broken implementation proves the survival case.
                <div key={i}>{item.render()}</div>
              ))
            ) : (
              input.children
            )}
            {input.props.text as string | undefined}
          </div>
        </ThemeContext>
      );
    }
    // Only the dialog draws into the portal, so only it declares it.
    return definition.kind === "dialog"
      ? implement<Definition>(definition, Primitive, { portal: true })
      : implement<Definition>(definition, Primitive);
  });
}
function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
export const pageOptions = {
  catalog,
  capabilities: conformanceCapabilities,
  manifest,
  implementations: implementations(),
  themes: [certifiedTheme, rackTheme].map((theme) => value(validateTheme(theme, catalog.vocabulary))),
  designSystems: [certifiedSystem, rackSystem].map((system) =>
    value(validateDesignSystem(withPagedList(system), { catalog, registry: {} })),
  ),
  fallback: "Unavailable",
};
const current: UiTree = {
  ...tree(),
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/draft", kind: "textField", props: { label: "Draft", value: "initial" } },
      { id: "root/other", kind: "textField", props: { label: "Other", value: "other" } },
      {
        id: "root/save",
        kind: "button",
        props: { label: "Save" },
        events: { onPress: { type: "setState", key: "reason", value: "saved" } },
      },
    ],
  },
};
const focus = (p: Page) => p.getByRole("textbox", { name: "Draft", exact: true });
/** A stack of three tasks whose reorder raises `tasks.move`, and a task card a bin files when it is dropped on it. */
const reorderTree: UiTree = {
  ...current,
  surfaceId: "reorder",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/list",
        kind: "stack",
        props: {},
        events: { onReorder: { type: "action", name: moveAction, args: {}, bindAll: true } },
        children: ["a", "b", "c"].map((key) => ({
          id: `root/list/${key}`,
          kind: "text",
          props: { text: `Task ${key}` },
        })),
      },
    ],
  },
};
const dropTree: UiTree = {
  ...current,
  surfaceId: "drop",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/card", kind: "text", props: { text: "Task t1" }, drag: { type: "task", value: "t1" } },
      {
        id: "root/bin",
        kind: "box",
        props: {},
        events: { onDrop: { type: "action", name: fileAction, args: {}, bind: "id" } },
        drop: { event: "onDrop", accepts: ["task"] },
        children: [{ id: "root/bin/label", kind: "text", props: { text: "Done" } }],
      },
    ],
  },
};
/** A surface chord with `mod`, a bare one, and a node chord on `Own` that `Save` also holds at surface scope. */
const shortcutTree: UiTree = {
  ...current,
  surfaceId: "shortcuts",
  root: {
    ...current.root,
    children: [
      { id: "root/draft", kind: "textField", props: { label: "Draft", value: "initial" } },
      ...(
        [
          ["Save", { "mod+s": { event: "onPress" } }],
          ["Next", { n: { event: "onPress", label: "Next" } }],
          ["Own", { "mod+s": { event: "onPress", scope: "node" } }],
        ] as const
      ).map(([label, keys]) => ({
        id: `root/${label.toLowerCase()}`,
        kind: "button",
        props: { label },
        events: { onPress: { type: "setState" as const, key: "reason", value: label } },
        keys,
      })),
    ],
  },
};
const overlayTree: UiTree = {
  ...current,
  surfaceId: "overlay",
  root: {
    ...current.root,
    children: [
      ...(current.root.children ?? []),
      { id: "root/dialog", kind: "dialog", props: { label: "Overlay", open: false } },
    ],
  },
};
export const overlayFixtures = [
  {
    kind: "dialog",
    tree: overlayTree,
    open: async (p: Page) => {
      await p.evaluate((serialized) => {
        const tree = JSON.parse(serialized) as UiTree;
        const host = document.querySelector("[data-lf-conformance]");
        const scope = (host?.shadowRoot ?? host)?.querySelector(".lf_surface");
        const [theme, tv] = (scope?.getAttribute("data-lf-theme") ?? "").split("@");
        const [system, sv] = (scope?.getAttribute("data-lf-ds") ?? "").split("@");
        if (!theme || !tv || !system || !sv) throw new Error("Missing fixture scope");
        window.liveframeConformance.mount(
          {
            ...tree,
            revision: 2,
            root: {
              ...tree.root,
              children: tree.root.children?.map((node) =>
                node.kind === "dialog" ? { ...node, props: { ...node.props, open: true } } : node,
              ),
            },
          },
          { theme: { id: theme, version: tv }, designSystem: { id: system, version: sv } },
        );
      }, JSON.stringify(overlayTree));
      await p.getByRole("dialog", { name: "Overlay" }).focus();
    },
    close: (p: Page) => p.keyboard.press("Escape"),
    content: (p: Page) => p.getByRole("dialog", { name: "Overlay", includeHidden: true }),
    backdrop: (p: Page) => p.locator(".lf_dialog_default_backdrop"),
    background: (p: Page) => p.getByRole("button", { name: "Save", exact: true, includeHidden: true }),
    exitCss: `
    .lf_dialog_default_backdrop { position: fixed; inset: 0; display: grid; place-items: center }
    @keyframes conformance-exit { from { opacity: 1 } to { opacity: 0 } }
    .lf_dialog_default_backdrop:is([data-exiting], [data-lf-exiting]) { animation: conformance-exit 400ms linear }
    @media (prefers-reduced-motion: reduce) {
      .lf_dialog_default_backdrop:is([data-exiting], [data-lf-exiting]) { animation: none }
    }
  `,
  },
];
export const textFixtures = [
  {
    kind: "textField",
    tree: {
      ...current,
      surfaceId: "text-bound",
      root: {
        id: "root",
        kind: "textField",
        props: { label: "Bound", value: "", maxLength: 3 },
        events: { onChange: { type: "setState", key: "reason" } },
      },
    },
    field: (p: Page) => p.getByRole("textbox", { name: "Bound" }),
    maxLength: 3,
  },
] satisfies { kind: string; tree: UiTree; field: (p: Page) => import("playwright").Locator; maxLength: number }[];
const gatedText = { id: "root/shown", kind: "text", props: { text: "Shown" }, when: { $path: "local.open" } };
const gated = (p: Page) => p.getByText("Shown", { exact: true });
const press = (name: string) => (p: Page) => p.getByRole("button", { name, exact: true }).click();
const localTree: UiTree = {
  ...current,
  surfaceId: "local",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/show",
        kind: "button",
        props: { label: "Show" },
        events: { onPress: { type: "setLocal", key: "open", value: true } },
      },
      {
        id: "root/hide",
        kind: "button",
        props: { label: "Hide" },
        events: { onPress: { type: "setLocal", key: "open", value: false } },
      },
      gatedText,
    ],
  },
};
/** The action the compound fixture raises; the `post-local` subject posts its local writes. */
export const compoundAction = "tasks.claim";
const compoundTree: UiTree = {
  ...current,
  surfaceId: "compound",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/claim",
        kind: "button",
        props: { label: "Claim" },
        events: {
          onPress: { type: "action", name: compoundAction, args: { id: "t1" }, local: [{ key: "open", value: true }] },
        },
      },
      gatedText,
    ],
  },
};
/** The action the fromLocal fixture raises; the `unfilled` subject posts it without its filled argument. */
export const fromLocalAction = "tasks.escalate";
const fromLocalTree: UiTree = {
  ...current,
  surfaceId: "from-local",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/title",
        kind: "textField",
        props: { label: "Title", value: "" },
        events: { onChange: { type: "setLocal", key: "title" } },
      },
      {
        id: "root/escalate",
        kind: "button",
        props: { label: "Escalate" },
        events: {
          onPress: { type: "action", name: fromLocalAction, args: { id: "t1" }, fromLocal: { reason: "title" } },
        },
      },
    ],
  },
};
/** A live filter on `local.title` that lowers both sides, so "SHIP" draws "Ship the importer" only. */
const ignoringCase = { $contains: [{ $lower: { $path: "self.text" } }, { $lower: { $path: "local.title" } }] };
const filterTree: UiTree = {
  ...current,
  surfaceId: "filter",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/filter",
        kind: "textField",
        props: { label: "Filter", value: "" },
        events: { onChange: { type: "setLocal", key: "title" } },
      },
      { id: "root/ship", kind: "text", props: { text: "Ship the importer" }, when: ignoringCase },
      { id: "root/write", kind: "text", props: { text: "Write the report" }, when: ignoringCase },
    ],
  },
};
const selectionTree: UiTree = {
  ...current,
  surfaceId: "selection",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/rows", kind: "pagedList", props: { label: "Tasks", rows: rowsHandle } },
      {
        id: "root/pick",
        kind: "button",
        props: { label: "Pick" },
        events: { onSelectionChange: { type: "setLocal", key: "picked" } },
      },
      {
        id: "root/archive",
        kind: "button",
        props: { label: "Archive" },
        events: {
          onPress: {
            type: "action",
            name: archiveAction,
            args: { rows: rowsHandle },
            fromLocal: { selection: "picked" },
          },
        },
      },
    ],
  },
};
/** Where the navigation fixture's button goes; the `forward-navigate` subject sends it to the host instead. */
export const taskTarget = "/tasks/t1";
const navigationTree: UiTree = {
  ...current,
  surfaceId: "navigation",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/open",
        kind: "button",
        props: { label: "Open" },
        events: { onPress: { type: "navigate", to: taskTarget } },
      },
    ],
  },
};
const confirmTree: UiTree = {
  ...current,
  surfaceId: "confirm",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/remove",
        kind: "button",
        props: { label: "Remove" },
        events: { onPress: { type: "action", name: removeAction, args: { id: "t1" } } },
      },
    ],
  },
};
const debouncedTree: UiTree = {
  ...current,
  surfaceId: "debounced",
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/commit",
        kind: "textField",
        props: { label: "Commit", value: "" },
        events: { onCommit: { type: "setState", key: "reason" } },
      },
    ],
  },
};

/** The view fixture's tree: a `pagedList` that remembers a width, or `rows` in its place at `revision`. */
function viewTree(
  rows: UiNode = { id: "root/rows", kind: "pagedList", props: { label: "Tasks", rows: rowsHandle } },
  revision = 1,
): UiTree {
  return { ...current, surfaceId: "view", revision, root: { ...current.root, children: [rows] } };
}

export const fixtures = {
  reorder: { tree: reorderTree, items: (p: Page) => p.locator("[data-reorder-item]") },
  drop: {
    tree: dropTree,
    source: (p: Page) => p.locator("[data-drag-source]"),
    target: (p: Page) => p.locator("[data-drop-target]"),
  },
  confirmation: {
    tree: confirmTree,
    act: press("Remove"),
    intents: [{ type: "action", name: removeAction, args: { id: "t1" } }],
  },
  queue: {
    tree: current,
    act: press("Save"),
    intents: [{ type: "setState", key: "reason", value: "saved" }],
  },
  debounced: {
    tree: debouncedTree,
    async act(p: Page) {
      // Three commits inside the event's `debounceMs`: one send, carrying the last.
      const field = p.getByRole("textbox", { name: "Commit" });
      for (const text of ["a", "ab", "abc"]) {
        await field.fill(text);
        await field.press("Enter");
      }
    },
    intents: [{ type: "setState", key: "reason", value: "abc" }],
  },
  local: { tree: localTree, show: press("Show"), hide: press("Hide"), gated },
  compound: {
    tree: compoundTree,
    act: press("Claim"),
    intents: [{ type: "action", name: compoundAction, args: { id: "t1" } }],
    gated,
  },
  fromLocal: {
    tree: fromLocalTree,
    async act(p: Page) {
      await p.getByRole("textbox", { name: "Title" }).fill("Urgent");
      await press("Escalate")(p);
    },
    intents: [{ type: "action", name: fromLocalAction, args: { id: "t1", reason: "Urgent" } }],
  },
  filter: {
    tree: filterTree,
    async act(p: Page) {
      const field = p.getByRole("textbox", { name: "Filter" });
      await field.fill("SHIP");
      await field.blur();
    },
    match: (p: Page) => p.getByText("Ship the importer", { exact: true }),
    miss: (p: Page) => p.getByText("Write the report", { exact: true }),
  },
  selection: {
    tree: selectionTree,
    async act(p: Page) {
      await press("Pick")(p);
      await press("Archive")(p);
    },
    intents: [{ type: "action", name: archiveAction, args: { rows: rowsHandle, selection: allButTwo } }],
  },
  navigation: { tree: navigationTree, act: press("Open"), targets: [taskTarget] },
  resources: {
    tree: {
      ...current,
      surfaceId: "resources",
      root: {
        ...current.root,
        children: [
          { id: "root/title", kind: "text", props: { text: "Tasks" } },
          { id: "root/rows", kind: "pagedList", props: { label: "Tasks", rows: rowsHandle } },
        ],
      },
    },
    read: press("Load more"),
    page: firstPage,
    rows: (p: Page) => p.getByRole("listitem").filter({ hasText: "First row" }),
  },
  upload: {
    tree: {
      ...current,
      surfaceId: "upload",
      root: {
        ...current.root,
        children: [
          {
            id: "root/attach",
            kind: "filePicker",
            props: { label: "Attachment" },
            events: { onUpload: { type: "action" as const, name: attachAction, args: {}, bind: "file" } },
          },
        ],
      },
    },
    act: press("Upload"),
  },
  view: {
    tree: viewTree(),
    write: press("Widen"),
    stored: savedWidth,
    shows: async (p: Page, value: Json) =>
      (await p.locator("[data-width]").getAttribute("data-width")) === String((value as { width?: unknown }).width),
    // The same node id, now a `text`, which declares no view state.
    changed: viewTree({ id: "root/rows", kind: "text", props: { text: "Tasks" } }, 2),
  },
  shortcuts: {
    tree: shortcutTree,
    focus: (p: Page) => p.getByRole("button", { name: "Own", exact: true }),
    input: focus,
    conflict: {
      ...current,
      surfaceId: "shortcut-conflict",
      root: {
        ...current.root,
        children: ["First", "Second"].map((label) => ({
          id: `root/${label.toLowerCase()}`,
          kind: "button",
          props: { label },
          // True from the start, so the validator cannot see the conflict and the surface reports it.
          when: { $not: { $path: "local.open" } },
          events: { onPress: { type: "setState" as const, key: "reason", value: label } },
          keys: { "mod+k": { event: "onPress" } },
        })),
      },
    },
  },
  focus: {
    tree: current,
    next: { ...current, revision: 2, focus: "root/other" },
    target: (p: Page) => p.getByRole("textbox", { name: "Other", exact: true }),
  },
  interactions: [
    {
      tree: formTree(),
      act: async (p: Page) => {
        await p.getByRole("textbox", { name: "Reason" }).fill("current fields");
        await p.getByRole("checkbox", { name: "Confirm" }).check();
        await p.getByRole("button", { name: "Submit fields" }).click();
      },
      intents: [{ type: "action", name: "form.submit", args: { id: "row", reason: "current fields", confirm: true } }],
    },
    {
      tree: current,
      act: (p: Page) => p.getByRole("button", { name: "Save", exact: true }).click(),
      intents: [{ type: "setState", key: "reason", value: "saved" }],
    },
  ],
  survival: {
    tree: current,
    next: {
      ...current,
      revision: 3,
      root: { ...current.root, children: [...(current.root.children ?? [])].reverse() },
    },
    focus,
    input: focus,
  },
};
export const examples = [current];
