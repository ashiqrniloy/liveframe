// Run by `bun scripts/release/archive-gate.ts --dir packages/starter` in the install directory, outside the checkout:
// the installed package must resolve its catalog document and digest, its generated modules and its peers on its own,
// and pass the design-system conformance suite (three themes, contrast audit on) the repository's tests run.
import { createDomRenderer } from "@arnilo/liveframe/dom";
import { designSystemSuite } from "@arnilo/liveframe/conformance";
import {
  catalog,
  catalogV2,
  designSystem,
  implementations,
  implementationsV2,
  primitiveCss,
  styles,
  themes,
} from "@arnilo/liveframe-starter";
import {
  catalog as domCatalog,
  catalogV2 as domCatalogV2,
  designSystem as domDesignSystem,
  domImplementations,
  domImplementationsV2,
  primitiveCss as domPrimitiveCss,
  styles as domStyles,
  themes as domThemes,
} from "@arnilo/liveframe-starter/dom";
import catalogDocument from "@arnilo/liveframe-starter/catalog.json" with { type: "json" };
import catalogV2Document from "@arnilo/liveframe-starter/catalog.v2.json" with { type: "json" };
import { Button } from "@arnilo/liveframe-starter/definitions";
import { Stack } from "@arnilo/liveframe-starter/ui";
import { Image as ImageV2 } from "@arnilo/liveframe-starter/v2/definitions";
import { Stack as StackV2 } from "@arnilo/liveframe-starter/v2/ui";

if (catalogDocument.catalogId !== catalog.catalogId) throw new Error("catalog.json does not match the catalog");
const digest = await Bun.file(new URL(import.meta.resolve("@arnilo/liveframe-starter/catalog.digest.md"))).text();
if (!digest.startsWith(`# ${catalog.catalogId}\n`)) throw new Error("catalog.digest.md does not match the catalog");
const index = await Bun.file(new URL(import.meta.resolve("@arnilo/liveframe-starter/catalog.index.md"))).text();
if (!index.startsWith(`# ${catalog.catalogId}\n`)) throw new Error("catalog.index.md does not match the catalog");
if (Button.kind !== "button" || typeof Stack !== "function") throw new Error("Generated modules did not load");
if (catalogV2Document.catalogId !== catalogV2.catalogId) throw new Error("catalog.v2.json does not match the catalog");
const digestV2 = await Bun.file(new URL(import.meta.resolve("@arnilo/liveframe-starter/catalog.v2.digest.md"))).text();
if (!digestV2.startsWith(`# ${catalogV2.catalogId}\n`))
  throw new Error("catalog.v2.digest.md does not match the catalog");
const indexV2 = await Bun.file(new URL(import.meta.resolve("@arnilo/liveframe-starter/catalog.v2.index.md"))).text();
if (!indexV2.startsWith(`# ${catalogV2.catalogId}\n`))
  throw new Error("catalog.v2.index.md does not match the catalog");
if (ImageV2.kind !== "image" || typeof StackV2 !== "function") throw new Error("Generated v2 modules did not load");
if (implementationsV2.length !== catalogV2.definitions.length) throw new Error("Incomplete starter.ui@2");
if (themes.length !== 3 || implementations.length !== catalog.definitions.length) throw new Error("Incomplete starter");
if (Object.values(styles()).some((sheet) => sheet.length === 0)) throw new Error("Empty sheet");
if (
  domCatalog.catalogId !== catalog.catalogId ||
  domCatalogV2.catalogId !== catalogV2.catalogId ||
  domDesignSystem.id !== designSystem.id ||
  domThemes.length !== 3 ||
  domPrimitiveCss !== primitiveCss ||
  domStyles().base !== styles().base
)
  throw new Error("@arnilo/liveframe-starter/dom re-exports do not match the root");
if (
  domImplementations.length !== catalog.definitions.length ||
  domImplementationsV2.length !== catalogV2.definitions.length
)
  throw new Error("Incomplete DOM registry");
createDomRenderer({ catalog: domCatalog, implementations: domImplementations });
createDomRenderer({ catalog: domCatalogV2, implementations: domImplementationsV2 });

const cases = designSystemSuite({
  catalog,
  themes,
  designSystems: [designSystem],
  sheets: [primitiveCss],
  contrast: true,
});
let failed = 0;
for (const c of cases) {
  try {
    await c.run();
  } catch (error) {
    failed++;
    console.error(`${c.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
console.log(`${cases.length - failed}/${cases.length} design-system conformance cases pass`);
process.exit(failed === 0 ? 0 : 1);
