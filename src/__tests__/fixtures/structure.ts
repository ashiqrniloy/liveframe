import type { Catalog, Result, Structure } from "../../index.ts";

const definition = (kind: string) => ({
  kind,
  description: "A primitive with parts.",
  variants: ["default", "quiet"],
  defaultVariant: "default",
  slots: ["root", "a", "b", "c"],
  props: { type: "object", properties: {}, required: [], additionalProperties: false },
  children: "any",
  events: {},
  styleProps: ["width", "direction"],
  a11y: { role: "group" },
});

/** Two kinds with four parts each, and an app state, for tables that name only what a test needs. */
export const structureCatalog = (structure?: Structure): Catalog =>
  ({
    format: "liveframe-catalog/1",
    catalogId: "structure.ui@1",
    description: "Primitives with a structure table.",
    vocabulary: {
      colourRoles: ["ink"],
      typographyRoles: ["body"],
      surfaceTypography: "body",
      surfaceRoles: [],
      fillableRoles: [],
      tones: {},
      space: ["space.1"],
      radius: [],
      size: [],
      breakpoints: [],
      states: { lifted: { attribute: "data-lifted", description: "Lifted." } },
    },
    definitions: [definition("box"), definition("meter")],
    ...(structure ? { structure } : {}),
  }) as Catalog;

export function css(result: Result<string>): string {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
