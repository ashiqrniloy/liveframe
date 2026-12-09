// Run by `bun scripts/release/archive-gate.ts --dir packages/starter` in an install directory with no React peers:
// `@arnilo/liveframe-starter/dom` must load and pass the startup registry check without React installed.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createDomRenderer } from "@arnilo/liveframe/dom";
import {
  catalog,
  catalogV2,
  designSystem,
  domImplementations,
  domImplementationsV2,
  primitiveCss,
  styles,
  themes,
} from "@arnilo/liveframe-starter/dom";

const modules = join(process.cwd(), "node_modules");
for (const forbidden of ["react", "react-dom", "react-aria-components", "@internationalized/date"]) {
  if (existsSync(join(modules, forbidden)))
    throw new Error(`${forbidden} must not be installed for the DOM-only check`);
}
if (domImplementations.length !== catalog.definitions.length) throw new Error("Incomplete starter.ui@1 DOM registry");
if (domImplementationsV2.length !== catalogV2.definitions.length)
  throw new Error("Incomplete starter.ui@2 DOM registry");
if (themes.length !== 3 || !designSystem.id || !primitiveCss || Object.values(styles()).some((sheet) => !sheet.length))
  throw new Error("Missing starter DOM style exports");
createDomRenderer({ catalog, implementations: domImplementations });
createDomRenderer({ catalog: catalogV2, implementations: domImplementationsV2 });
console.log(
  `ok @arnilo/liveframe-starter/dom loaded without React (${domImplementations.length} v1, ${domImplementationsV2.length} v2 kinds)`,
);
