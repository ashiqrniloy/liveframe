/** @jsxImportSource @arnilo/liveframe/sdk */
import { expect, test } from "bun:test";
import { compileValidator, type UiNode } from "@arnilo/liveframe";
import { createRenderer } from "@arnilo/liveframe/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { catalogV2 } from "../catalog.ts";
import { designSystem } from "../design-system.ts";
import { implementationsV2 } from "../implementations.tsx";
import { themes } from "../themes.ts";
import { Button, Icon, MenuItem } from "../ui.v2.gen.ts";
import { capabilities, manifest } from "./host.ts";

const manifestV2 = { ...manifest, catalogId: catalogV2.catalogId };
const validator = compileValidator({ catalog: catalogV2, capabilities, manifest: manifestV2 });
const { Surface } = createRenderer({ catalog: catalogV2, implementations: implementationsV2 });
const [theme] = themes;
if (!theme) throw new Error("Missing theme");
const tree = (root: UiNode) => ({
  format: "liveframe/1" as const,
  catalogId: catalogV2.catalogId,
  surfaceId: "icons",
  revision: 1,
  root,
});

test("starter_rejects_an_unknown_icon_name", () => {
  const nodes: UiNode[] = [
    { id: "root", kind: "icon", props: { name: "spaceship" } },
    { id: "root", kind: "button", props: { label: "Save", icon: "chek" } },
  ];
  expect(nodes.map((root) => validator.validateTree(tree(root)))).toMatchObject([
    { ok: false, errors: [{ kind: "invalid-prop", pointer: "/root/props/name", expected: "a declared icon name" }] },
    {
      ok: false,
      errors: [
        { kind: "invalid-prop", pointer: "/root/props/icon", expected: "a declared icon name (nearest: check)" },
      ],
    },
  ]);
  // Every name the catalog declares draws a glyph, so the `◇` placeholder is unreachable on `starter.ui@2`.
  const icons = catalogV2.vocabulary.icons ?? [];
  expect(icons).toHaveLength(11);
  for (const name of icons) {
    const checked = tree({ id: "root", kind: "icon", props: { name } });
    expect(validator.validateTree(checked).ok).toBe(true);
    const markup = renderToString(
      createElement(Surface, { tree: checked, validator, theme, designSystem, fallback: "Unavailable", onIntent() {} }),
    );
    expect(markup).toContain(`data-icon="${name}"`);
    expect(markup).not.toContain("◇");
  }
});

test("generated_types_reject_an_undeclared_icon_name", () => {
  const valid = [
    <Icon key="a" name="check" />,
    <Button key="b" label="Next" icon="arrow-right" />,
    <MenuItem key="c" label="Refresh" icon="refresh" />,
  ];
  // @ts-expect-error: the icon name is one of the catalog's declared icons
  const icon = <Icon name="spaceship" />;
  // @ts-expect-error: button icons are declared icons too
  const button = <Button label="Save" icon="chek" />;
  // @ts-expect-error: and so are menu item icons
  const menuItem = <MenuItem label="Open" icon="folder" />;
  expect([...valid, icon, button, menuItem]).toHaveLength(6);
});
