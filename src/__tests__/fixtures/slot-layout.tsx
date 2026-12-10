// A layout widget with three slots over the proof catalog plus one slot kind (plan 053 Task 4): the trees, a validator
// per surface, and generic implementations for both adapters. The slot kind draws what the surface's filler returns.
import { createElement, type ReactNode } from "react";
import { type DomImplementation, implement as implementDom, place } from "../../dom/index.ts";
import {
  type Catalog,
  type CompiledValidator,
  compileValidator,
  type Intent,
  type IntentOrigin,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "../../index.ts";
import { createRenderer, type ImplementationProps, implement } from "../../react/index.ts";
import manifest from "./proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./proof/capabilities.json" with { type: "json" };
import rawCatalog from "./proof/catalog.json" with { type: "json" };

const region = {
  kind: "region",
  description: "A place the host fills with other surfaces.",
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root"],
  styleProps: ["padding", "grow"],
  a11y: { role: "generic" },
  slot: true,
  children: "none",
  events: {},
  props: {
    type: "object",
    properties: { name: { type: "string", minLength: 1, maxLength: 64 } },
    required: ["name"],
    additionalProperties: false,
  },
};
const checked = validateCatalog({ ...rawCatalog, definitions: [...rawCatalog.definitions, region] });
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
export const catalog: Catalog = checked.value;
export const identity = { id: "certified", version: "1.0.0" };
export const SLOTS = ["header", "main", "aside"] as const;
export type SlotName = (typeof SLOTS)[number];

/**
 * The layout's validator knows no `reason` state key, which every slotted tree writes: a slotted tree checked with the
 * layout's validator is refused, so a renderer that shares validators across surfaces draws a fallback.
 */
const { reason: _reason, ...layoutState } = manifest.state.properties;
const { reason: _initial, ...layoutInitial } = manifest.initialState;
export const layoutValidator: CompiledValidator = compileValidator({
  catalog,
  capabilities,
  manifest: {
    ...manifest,
    state: {
      ...manifest.state,
      properties: layoutState,
      required: manifest.state.required.filter((key) => key !== "reason"),
    },
    initialState: layoutInitial,
  },
});
/** Each slotted surface's own validator. */
export const slotValidators: Readonly<Record<SlotName, CompiledValidator>> = {
  header: compileValidator({ catalog, capabilities, manifest }),
  main: compileValidator({ catalog, capabilities, manifest }),
  aside: compileValidator({ catalog, capabilities, manifest }),
};

/** The layout: an optional outer button, then one region per name in `order`, in a row when `columns` is set. */
export function layoutTree(
  revision = 1,
  {
    order = SLOTS,
    columns = false,
    button = false,
  }: { order?: readonly string[]; columns?: boolean; button?: boolean } = {},
): UiTree {
  const parent = columns ? "root/columns" : "root";
  const regions: UiNode[] = order.map((name) => ({ id: `${parent}/${name}`, kind: "region", props: { name } }));
  const children: UiNode[] = [
    ...(button
      ? [
          {
            id: "root/outer",
            kind: "button",
            props: { label: "Outer" },
            events: { onPress: { type: "setState" as const, key: "filter", value: "all" } },
          },
        ]
      : []),
    ...(columns ? [{ id: "root/columns", kind: "stack", props: {}, children: regions }] : regions),
  ];
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "layout",
    revision,
    root: { id: "root", kind: "stack", props: {}, children },
  };
}

/** One slotted surface: a text and a button that writes `reason`, a state key only the slotted validators know. */
export function slottedTree(name: string, revision = 1, { button = true } = {}): UiTree {
  const children: UiNode[] = [{ id: "root/title", kind: "text", props: { text: `Slot ${name}` } }];
  if (button)
    children.push({
      id: "root/press",
      kind: "button",
      props: { label: `Press ${name}` },
      events: { onPress: { type: "setState", key: "reason", value: name } },
    });
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: `slot-${name}`,
    revision,
    root: { id: "root", kind: "stack", props: {}, children },
  };
}

/** Generic React implementations: a button raises `onPress`, the slot kind draws its filler, the rest are boxes. */
export const reactImplementations = catalog.definitions.map((definition) =>
  implement(definition, (input: ImplementationProps) => {
    const className = input.slot("root");
    if (definition.kind === "region") {
      const name = String(input.props.name);
      return (
        <div id={input.domId} className={className} style={input.style} data-slot={name}>
          {input.fill?.({ name })}
        </div>
      );
    }
    if (definition.kind === "button")
      return (
        <button id={input.domId} type="button" className={className} onClick={() => input.emit("onPress")}>
          {String(input.props.label)}
        </button>
      );
    return createElement(
      "div",
      { id: input.domId, className, style: input.style },
      input.props.text as string | undefined,
      input.children,
    );
  }),
);
export const { Surface } = createRenderer({ catalog, implementations: reactImplementations });

export type Recorded = { readonly surface: string; readonly intent: Intent; readonly origin: IntentOrigin };

/** The app's page: the layout surface, and one surface per slot with its own tree, validator and `onIntent`. */
export function Page({
  layout,
  slots,
  record,
}: {
  readonly layout: UiTree;
  readonly slots: Readonly<Partial<Record<SlotName, unknown>>>;
  readonly record: (entry: Recorded) => void;
}): ReactNode {
  return (
    <Surface
      tree={layout}
      validator={layoutValidator}
      theme={identity}
      designSystem={identity}
      fallback={<p data-fallback="layout">Layout unavailable</p>}
      onIntent={(intent, origin) => record({ surface: "layout", intent, origin })}
      fill={({ name }) => {
        const tree = slots[name as SlotName];
        return tree === undefined ? null : (
          <Surface
            tree={tree}
            validator={slotValidators[name as SlotName]}
            theme={identity}
            designSystem={identity}
            fallback={<p data-fallback={name}>Slot {name} unavailable</p>}
            onIntent={(intent, origin) => record({ surface: name, intent, origin })}
          />
        );
      }}
    />
  );
}

/** Generic `/dom` implementations, the same elements as the React ones. */
export const domImplementations: DomImplementation[] = catalog.definitions.map((definition) =>
  implementDom(definition, (node, element) => {
    const tag = definition.kind === "button" ? "button" : "div";
    const drawn = (element ?? document.createElement(tag)) as HTMLElement;
    if (!element) {
      drawn.id = node.domId;
      if (definition.kind === "button") {
        drawn.setAttribute("type", "button");
        drawn.addEventListener("click", () => node.emit("onPress"));
      }
    }
    drawn.className = node.slot("root");
    if (definition.kind === "region") {
      const name = String(node.props.name);
      drawn.setAttribute("data-slot", name);
      const content = node.fill?.({ name });
      place(drawn, content ? [content] : []);
    } else if (definition.kind === "button") drawn.textContent = String(node.props.label);
    else {
      const text = typeof node.props.text === "string" ? [document.createTextNode(node.props.text)] : [];
      place(drawn, [...text, ...node.children]);
    }
    return drawn;
  }),
);
