import { type Definition, obj, str } from "@arnilo/liveframe";
import { implement } from "@arnilo/liveframe/react";

/** The acceptance host's slot kind: a layout widget names slots, the host fills them (LF-52). */
export const region = {
  kind: "region",
  description: "A place in a layout widget that the host fills with other placements' surfaces.",
  props: obj({ name: str({ minLength: 1, maxLength: 64 }) }),
  children: "none",
  events: {},
  slot: true,
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root"],
  styleProps: ["padding", "grow", "shrink", "basis", "minWidth", "maxWidth", "width"],
  a11y: { role: "generic" },
} as const satisfies Definition;

export const regionImplementation = implement(region, ({ props, slot, style, fill }) => (
  <div className={slot("root")} style={style} data-region={props.name}>
    {fill?.({ name: props.name })}
  </div>
));
