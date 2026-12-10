import type { Definition, Json } from "@arnilo/liveframe";
import { type ImplementationProps, implement, type PortalProps } from "@arnilo/liveframe/react";
import { createElement, type ReactNode, useCallback, useEffect, useState } from "react";
import * as Aria from "react-aria-components";
import { catalog } from "../app.ts";

type Layout = { semantics?: string; label?: string };

function bind<P>(kind: string, Component: (context: ImplementationProps<Definition, P>) => ReactNode) {
  const definition = catalog.definitions.find((entry) => entry.kind === kind);
  if (!definition) throw new Error(`Missing primitive: ${kind}`);
  return implement<Definition, P>(definition, Component);
}
/** An overlay draws into the surface's portal, so it declares it and draws again once the portal mounts. */
function bindOverlay<P>(kind: string, Component: (context: PortalProps<Definition, P>) => ReactNode) {
  const definition = catalog.definitions.find((entry) => entry.kind === kind);
  if (!definition) throw new Error(`Missing primitive: ${kind}`);
  return implement<Definition, P>(definition, Component, { portal: true });
}

// A host-owned value follows the incoming one when the widget sends a new one, and is local between renders.
function useValue<T>(incoming: T) {
  const [value, setValue] = useState(incoming);
  const [previous, setPrevious] = useState(incoming);
  if (previous !== incoming) {
    setPrevious(incoming);
    setValue(incoming);
  }
  return [value, setValue] as const;
}

const tags: Record<string, string> = {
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
};

// Layout semantics pick the element; without one a layout primitive stays a plain div.
const layout = ({ props, slot, style, children }: ImplementationProps<Definition, Layout>) =>
  createElement(
    (props.semantics && tags[props.semantics]) || "div",
    { className: slot("root"), style, ...(props.label ? { "aria-label": props.label } : {}) },
    children,
  );

type Column = { key: string; label: string };
/** A cell's text: the row's scalar member at `key`; anything else draws nothing. */
const cell = (row: Json, key: string) => {
  const value =
    row !== null && typeof row === "object" && !Array.isArray(row)
      ? (row as { readonly [key: string]: Json })[key]
      : undefined;
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : "";
};

/**
 * A table over a collection handle. It reads pages through `resource("rows")` in an effect, so the server draws no
 * row, and reads the next one on `More`. Every page it gets has passed the resource's `row` schema (law 2); a failed
 * read is the primitive's to show.
 */
function PagedTable({
  props,
  slot,
  style,
  resource,
}: ImplementationProps<Definition, { label: string; columns: Column[] }>) {
  const reader = resource("rows");
  const [rows, setRows] = useState<readonly Json[]>([]);
  const [next, setNext] = useState<string>();
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    (cursor?: string) =>
      reader.read({ ...(cursor === undefined ? {} : { cursor }), limit: 50 }).then(
        (page) => {
          setRows((drawn) => (cursor === undefined ? page.rows : [...drawn, ...page.rows]));
          setNext(page.next);
        },
        () => setFailed(true),
      ),
    [reader],
  );
  useEffect(() => void load(), [load]);
  return (
    <div className={slot("root")} style={style}>
      <table aria-label={props.label}>
        <thead>
          <tr>
            {props.columns.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={cell(row, "id") || i}>
              {props.columns.map((column) => (
                <td key={column.key}>{cell(row, column.key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {failed ? <p role="status">The log could not be loaded.</p> : null}
      {next !== undefined ? (
        <Aria.Button className={slot("root")} onPress={() => void load(next)}>
          More
        </Aria.Button>
      ) : null}
    </div>
  );
}

export const implementations = [
  bind<{ label: string; columns: Column[] }>("pagedTable", PagedTable),
  bind<Layout>("box", layout),
  bind<Layout>("stack", layout),
  bind<Layout>("inline", layout),
  // The slot kind: a box that draws what the host's filler returns for its name, usually other placements' surfaces.
  bind<{ name: string }>("region", ({ props, slot, style, fill }) => (
    <div className={slot("root")} style={style} data-region={props.name}>
      {fill?.({ name: props.name })}
    </div>
  )),
  bind<{ text: string }>("text", ({ props, slot, style }) => (
    <span className={slot("root")} style={style}>
      {props.text}
    </span>
  )),
  bind<{ text: string }>("hint", ({ props, slot, style, domId }) => (
    <p id={domId} className={slot("root")} style={style}>
      {props.text}
    </p>
  )),
  bind<{ text: string; level: number }>("heading", ({ props, slot, style }) =>
    createElement(`h${props.level}`, { className: slot("root"), style }, props.text),
  ),
  bind<{ label: string; disabled?: boolean; current?: boolean; pressed?: boolean }>(
    "button",
    ({ props, slot, style, emit, domId }) => (
      <Aria.Button
        id={domId}
        isDisabled={props.disabled ?? false}
        {...(props.current ? { "aria-current": "true" as const } : {})}
        {...(props.pressed === undefined ? {} : { "aria-pressed": props.pressed })}
        className={slot("root")}
        style={style}
        onPress={() => emit("onPress")}
      >
        <span className={slot("label")}>{props.label}</span>
      </Aria.Button>
    ),
  ),
  bind<{
    label: string;
    value?: string;
    placeholder?: string;
    multiline?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    maxLength?: number;
    describedBy?: string;
  }>("textField", function TextField({ props, slot, style, emit, domId }) {
    const [value, setValue] = useValue(props.value ?? "");
    const input = {
      id: domId,
      className: slot("input"),
      ...(props.placeholder === undefined ? {} : { placeholder: props.placeholder }),
      onBlur: () => emit("onChange", value),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing && (!props.multiline || event.ctrlKey)) {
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
  bindOverlay<{ label: string; open?: boolean }>(
    "dialog",
    function Dialog({ props, slot, style, children, emit, portal }) {
      const [open, setOpen] = useValue(props.open ?? false);
      return (
        <div className={slot("root")} style={style}>
          {/* A modal that mounts before the scoped portal exists is hidden by the later mount and never dismissed
            (plan 010 F1), so an already-open dialog waits for the portal. */}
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
  ),
];
