#!/usr/bin/env bun
import { LiveframeFailure } from "../errors.ts";
import { type Capabilities, validateCapabilities } from "../formats/capabilities.ts";
import { type Catalog, validateCatalog } from "../formats/catalog.ts";
import { type Manifest, validateLocal, validateManifest } from "../formats/manifest.ts";
import { errorMessage } from "../internal.ts";
import { checkPackages, type PackageCheck } from "../pack/check.ts";
import { templateRunner } from "../preview/template.ts";
import {
  generate,
  generateDefinitions,
  generateDigest,
  generateElementsSchema,
  generateTemplateSchema,
} from "../sdk/gen.ts";
import { CaptureError, type CaptureOptions } from "./capture.ts";

const captureUsage =
  "Usage: liveframe preview capture <url> --out <dir> [--scenario <a,b>] [--width <n,m>] [--theme <id@v,…>] [--design-system <id@v,…>] [--local <json-or-file>] [--layout] [--text-scale <n,m>] [--forced-colors <none,active>] [--reduced-motion <no-preference,reduce>] [--allow-host <a,b>]";

/** `--name value` pairs and the bare `--layout` flag; anything repeated or unknown is a usage error. */
function captureFlags(flags: string[]): { values: Map<string, string>; layout: boolean } {
  const valued = [
    "--out",
    "--scenario",
    "--local",
    "--width",
    "--theme",
    "--design-system",
    "--text-scale",
    "--forced-colors",
    "--reduced-motion",
    "--allow-host",
  ];
  const values = new Map<string, string>();
  let layout = false;
  for (let i = 0; i < flags.length; i += 2) {
    const name = flags[i];
    if (name === "--layout" && !layout) {
      layout = true;
      i--;
      continue;
    }
    const value = flags[i + 1];
    if (!valued.includes(name ?? "") || values.has(name ?? "")) throw new Error(captureUsage);
    if (!value || value.startsWith("--")) throw new Error(captureUsage);
    values.set(name as string, value);
  }
  return { values, layout };
}

/** The media axes named on the command line, validated against their declared values. */
function captureMedia(list: (name: string) => string[] | undefined) {
  const forced = ["none", "active"];
  const motion = ["no-preference", "reduce"];
  const oneOf = <T extends string>(name: string, declared: readonly T[]): readonly T[] | undefined => {
    const values = list(name) as T[] | undefined;
    if (values && !values.every((value) => declared.includes(value))) throw new Error(captureUsage);
    return values;
  };
  const textScale = list("--text-scale")?.map(Number);
  if (textScale?.some((scale) => !Number.isFinite(scale) || scale <= 0)) throw new Error(captureUsage);
  const forcedColors = oneOf("--forced-colors", forced as readonly ("none" | "active")[]);
  const reducedMotion = oneOf("--reduced-motion", motion as readonly ("no-preference" | "reduce")[]);
  return {
    ...(textScale && { textScale }),
    ...(forcedColors && { forcedColors }),
    ...(reducedMotion && { reducedMotion }),
  };
}

async function previewCapture(args: string[]): Promise<number> {
  const [url, ...flags] = args;
  const { values, layout } = captureFlags(flags);
  const out = values.get("--out");
  if (!url || !out || !URL.canParse(url)) throw new Error(captureUsage);
  const list = (name: string) => values.get(name)?.split(",");
  const widths = list("--width")?.map(Number);
  if (widths?.some((width) => !Number.isInteger(width) || width <= 0)) throw new Error(captureUsage);
  const media = captureMedia(list);
  const local = values.get("--local");
  let initial: CaptureOptions["local"];
  if (local !== undefined) {
    try {
      initial = local.trimStart().startsWith("{") ? JSON.parse(local) : await Bun.file(local).json();
    } catch {
      throw new Error("Expected --local to be a JSON object or a path to a JSON file");
    }
  }
  try {
    const { capture } = await import("./capture.ts");
    const index = await capture(url, {
      out,
      local: initial,
      scenarios: list("--scenario"),
      widths,
      themes: list("--theme"),
      designSystems: list("--design-system"),
      ...(layout && { layout }),
      ...(Object.keys(media).length > 0 && { media }),
      allowHosts: list("--allow-host"),
    });
    const failed = index.cells.filter((cell) => cell.errors.length > 0);
    for (const cell of failed) console.error(`${cell.png}: ${cell.errors.length} render error(s)`);
    return failed.length > 0 ? 1 : 0;
  } catch (error) {
    // A capture that could not run reports its message and a status, whatever the kind.
    if (error instanceof CaptureError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

const mcpUsage = "Usage: liveframe mcp <config-module>";

async function mcpCommand(args: string[]): Promise<number> {
  const [config, ...rest] = args;
  if (!config || rest.length > 0) throw new Error(mcpUsage);
  try {
    const { mcp } = await import("./mcp.ts");
    return await mcp(config);
  } catch (error) {
    if (error instanceof Error && error.name === "McpSdkMissing") {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

const checkPackagesUsage = "Usage: liveframe check-packages <store-dir> --catalog <file> --capabilities <file>";
const checkUsage = "Usage: liveframe check <dir> [--catalog <file> --capabilities <file>]";

/**
 * The `<dir> --catalog <file> --capabilities <file>` arguments both check commands take. Each flag is given
 * at most once; `required` makes the pair mandatory, and otherwise it is both or neither.
 */
function installFlags(args: string[], usage: string, required: boolean) {
  const [dir, ...flags] = args;
  const files = new Map<string, string>();
  for (let i = 0; i < flags.length; i += 2) {
    const name = flags[i];
    const file = flags[i + 1];
    if ((name !== "--catalog" && name !== "--capabilities") || files.has(name) || !file || file.startsWith("--"))
      throw new Error(usage);
    files.set(name, file);
  }
  if (!dir || dir.startsWith("--") || files.size === 1 || (required && files.size === 0)) throw new Error(usage);
  return { dir, catalogFile: files.get("--catalog"), capabilitiesFile: files.get("--capabilities") };
}

/** The validated catalog and capabilities named on the command line, or their errors printed and exit 2. */
async function readInstall(catalogFile: string, capabilitiesFile: string) {
  const catalog = validateCatalog(await Bun.file(catalogFile).json());
  const capabilities = validateCapabilities(await Bun.file(capabilitiesFile).json());
  if (catalog.ok && capabilities.ok) return { catalog: catalog.value, capabilities: capabilities.value };
  console.error(JSON.stringify(!catalog.ok ? catalog.errors : capabilities.ok ? [] : capabilities.errors, null, 2));
  return undefined;
}

/**
 * Reports every document under a directory against its format's install validator, with the migration
 * heading of a registered break. It never writes and never runs widget code (law 1). Exit 0 when all are ok,
 * 1 when any is not, 2 on a usage error or an invalid catalog or capabilities.
 */
async function checkCommand(args: string[]): Promise<number> {
  const { dir, catalogFile, capabilitiesFile } = installFlags(args, checkUsage, false);
  const install = catalogFile && capabilitiesFile ? await readInstall(catalogFile, capabilitiesFile) : undefined;
  if (catalogFile && !install) return 2;
  const { checkDirectory, readBreaks } = await import("./check.ts");
  const breaks = await readBreaks(new URL("../../scripts/release/api/", import.meta.url));
  const report = await checkDirectory(dir, { ...(install && { install }), breaks });
  console.log(JSON.stringify(report, null, 2));
  const failed = report.filter((entry) => "ok" in entry && !entry.ok).length;
  const skipped = report.filter((entry) => "skipped" in entry).length;
  console.error(`liveframe check: ${report.length} files, ${failed} failed, ${skipped} skipped`);
  return failed > 0 ? 1 : 0;
}

const migrateUsage = "Usage: liveframe migrate <dir> --to <version> [--catalog <file> --capabilities <file>] [--write]";

/**
 * Plans the registered record migrations up to `--to` for a directory and, with `--write`, applies them.
 * A dry run prints the plan and exits 1 when there is work; nothing to do prints "nothing to migrate" and
 * exits 0. With `--write` it validates every rewritten document first and then runs `liveframe check`.
 */
async function migrateCommand(args: string[]): Promise<number> {
  const rest = [...args];
  const write = rest.includes("--write");
  if (write) rest.splice(rest.indexOf("--write"), 1);
  const at = rest.indexOf("--to");
  const to = at > 0 ? rest[at + 1] : undefined;
  if (!to || !/^\d+\.\d+\.\d+$/.test(to) || rest.includes("--write")) throw new Error(migrateUsage);
  rest.splice(at, 2);
  if (rest.includes("--to")) throw new Error(migrateUsage);
  const { dir, catalogFile, capabilitiesFile } = installFlags(rest, migrateUsage, false);
  const install = catalogFile && capabilitiesFile ? await readInstall(catalogFile, capabilitiesFile) : undefined;
  if (catalogFile && !install) return 2;
  const { migrateDirectory } = await import("./migrate.ts");
  const result = await migrateDirectory(dir, { to, write, ...(install && { install }) });
  if ("nothing" in result) console.log("nothing to migrate");
  else console.log(JSON.stringify(result, (key, value) => (key === "code" ? undefined : value), 2));
  return result.code;
}

/**
 * Reports every package a `fileStore` holds against a catalog and capabilities. Template packages
 * are verified and rendered (`templateRunner` runs no author code); code packages are only
 * verified, because the CLI never runs widget code (law 1). Exit 0 when all are ok, 1 when any
 * is not, 2 when the catalog or capabilities are invalid.
 */
async function checkPackagesCommand(args: string[]): Promise<number> {
  const { dir, catalogFile, capabilitiesFile } = installFlags(args, checkPackagesUsage, true);
  const install = await readInstall(catalogFile as string, capabilitiesFile as string);
  if (!install) return 2;
  const runner = templateRunner();
  const report: PackageCheck[] = [];
  for (const file of (await Array.fromAsync(new Bun.Glob("packages/*/*.json").scan({ cwd: dir }))).sort()) {
    let doc: unknown;
    try {
      doc = await Bun.file(`${dir}/${file}`).json();
    } catch {
      report.push({
        id: file,
        version: "",
        hash: "",
        ok: false,
        errors: [{ kind: "invalid-document", pointer: "", message: "Invalid JSON record" }],
      });
      continue;
    }
    const isTemplate = typeof doc === "object" && doc !== null && "template" in doc;
    report.push(...(await checkPackages([doc], { ...install, ...(isTemplate ? { runner } : {}) })));
  }
  console.log(JSON.stringify(report, null, 2));
  return report.every((entry) => entry.ok) ? 0 : 1;
}

const genUsage =
  "Usage: liveframe gen <catalog.json> --out <file> [--check] [--implementations | --elements-schema [--local <file>] [--capabilities <file>] [--strict [--depth <n>]] | --template-schema [--manifest <file>] [--capabilities <file>] [--structured-subset | --strict [--depth <n>]] [--bound] | --digest [--capabilities <file>] [--local <file>] [--budget <chars>] [--bound --manifest <file>] [--index | --kinds <a,b,...>]]";

const genBooleans = [
  "--check",
  "--implementations",
  "--elements-schema",
  "--template-schema",
  "--structured-subset",
  "--strict",
  "--digest",
  "--bound",
  "--index",
];
const genValued = ["--out", "--manifest", "--capabilities", "--local", "--budget", "--kinds", "--depth"];

/** The boolean flags given and the valued flags' values, each at most once. */
function readGenFlags(flags: string[]) {
  const given = new Set<string>();
  const values = new Map<string, string>();
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i] ?? "";
    const next = flags[i + 1];
    if (genBooleans.includes(flag) && !given.has(flag)) given.add(flag);
    else if (genValued.includes(flag) && !values.has(flag) && next && !next.startsWith("--"))
      values.set(flag, flags[++i] as string);
    else throw new Error(genUsage);
  }
  return { given, values };
}

function parseStrictFlags(
  given: ReadonlySet<string>,
  values: ReadonlyMap<string, string>,
  mode: { elements: boolean; template: boolean; subset: boolean },
) {
  const strict = given.has("--strict");
  const depthText = values.get("--depth");
  const depth = depthText === undefined ? undefined : Number(depthText);
  if (strict && ((!mode.elements && !mode.template) || mode.subset)) throw new Error(genUsage);
  if (depth !== undefined && (!strict || !Number.isSafeInteger(depth) || depth < 1 || depth > 12))
    throw new Error(genUsage);
  return { strict, depth };
}

function genFlags(flags: string[]) {
  const { given, values } = readGenFlags(flags);
  const implementations = given.has("--implementations");
  const elements = given.has("--elements-schema");
  const template = given.has("--template-schema");
  const digest = given.has("--digest");
  if (Number(implementations) + Number(elements) + Number(template) + Number(digest) > 1) throw new Error(genUsage);
  const subset = given.has("--structured-subset");
  const manifest = values.get("--manifest");
  const capabilities = values.get("--capabilities");
  const bound = given.has("--bound");
  // `--bound` reads the ephemeral manifest's data, so it needs `--manifest` (and with it `--capabilities`).
  if (bound && (!(template || digest) || !manifest)) throw new Error(genUsage);
  if (!template && (subset || (manifest && !bound))) throw new Error(genUsage);
  if (!template && !digest && !elements && capabilities) throw new Error(genUsage);
  const local = values.get("--local");
  if (!elements && !digest && local) throw new Error(genUsage);
  const budgetText = values.get("--budget");
  const budget = budgetText === undefined ? undefined : Number(budgetText);
  if (budget !== undefined && (!digest || !Number.isSafeInteger(budget) || budget < 0)) throw new Error(genUsage);
  const index = given.has("--index");
  const kindsText = values.get("--kinds");
  if ((index || kindsText !== undefined) && !digest) throw new Error(genUsage);
  if (index && kindsText !== undefined) throw new Error(genUsage);
  const kinds = kindsText === undefined ? undefined : kindsText.split(",").map((entry) => entry.trim());
  const { strict, depth } = parseStrictFlags(given, values, { elements, template, subset });
  return {
    out: values.get("--out"),
    check: given.has("--check"),
    implementations,
    elements,
    template,
    digest,
    bound,
    budget,
    index,
    kinds,
    subset,
    strict,
    depth,
    manifest,
    capabilities,
    local,
  };
}

type GenInputs = { readonly capabilities?: Capabilities; readonly manifest?: Manifest };

/** The capabilities and manifest files `--template-schema` and `--digest --bound` narrow by, checked. */
async function genInputs(
  catalog: Catalog,
  flags: { manifest: string | undefined; capabilities: string | undefined },
): Promise<{ ok: true; value: GenInputs } | { ok: false; errors: readonly unknown[] }> {
  if (!flags.capabilities) {
    if (flags.manifest) throw new Error("--manifest needs --capabilities");
    return { ok: true, value: {} };
  }
  const capabilities = validateCapabilities(await Bun.file(flags.capabilities).json());
  if (!capabilities.ok) return capabilities;
  if (!flags.manifest) return { ok: true, value: { capabilities: capabilities.value } };
  // A manifest is checked against its capabilities, so naming one without the other cannot be validated.
  const manifest = validateManifest(await Bun.file(flags.manifest).json(), {
    catalog,
    capabilities: capabilities.value,
  });
  if (!manifest.ok) return manifest;
  return { ok: true, value: { capabilities: capabilities.value, manifest: manifest.value } };
}

/** `--template-schema`: the per-catalog template schema, narrowed by the optional manifest and capabilities. */
async function templateSchema(
  catalog: Catalog,
  flags: {
    subset: boolean;
    strict: boolean;
    depth: number | undefined;
    bound: boolean;
    manifest: string | undefined;
    capabilities: string | undefined;
  },
): Promise<GenOutput> {
  const inputs = await genInputs(catalog, flags);
  if (!inputs.ok) return inputs;
  try {
    return {
      ok: true,
      text: generateTemplateSchema(catalog, {
        ...inputs.value,
        structuredSubset: flags.subset,
        ...(flags.bound ? { bound: true } : {}),
        ...(flags.strict ? { strict: true } : {}),
        ...(flags.depth === undefined ? {} : { depth: flags.depth }),
      }),
    };
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors, exit: 1 };
    throw error;
  }
}

/** `--digest`: the agent-facing catalog description; over `--budget` it exits 1 and writes nothing. */
async function digest(
  catalog: Catalog,
  flags: {
    capabilities: string | undefined;
    manifest: string | undefined;
    bound: boolean;
    local: string | undefined;
    budget: number | undefined;
    index: boolean;
    kinds: readonly string[] | undefined;
  },
): Promise<GenOutput> {
  const inputs = await genInputs(catalog, flags);
  if (!inputs.ok) return inputs;
  const local = flags.local ? validateLocal(await Bun.file(flags.local).json()) : undefined;
  if (local && !local.ok) return local;
  try {
    const text = generateDigest(catalog, {
      ...inputs.value,
      ...(flags.bound ? { bound: true } : {}),
      ...(local ? { local: local.value } : {}),
      ...(flags.budget === undefined ? {} : { budget: flags.budget }),
      ...(flags.index ? { index: true } : {}),
      ...(flags.kinds === undefined ? {} : { kinds: flags.kinds }),
    });
    return { ok: true, text };
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors, exit: 1 };
    throw error;
  }
}

/** `--elements-schema`: element JSON for the catalog, with the optional `local` schema and the capabilities' navigation rule. */
async function elementsSchema(
  catalog: Catalog,
  flags: {
    capabilities: string | undefined;
    local: string | undefined;
    strict: boolean;
    depth: number | undefined;
  },
): Promise<GenOutput> {
  // The `local` file holds the object schema the caller passes to `ephemeralManifest` (spec §8).
  const local = flags.local ? validateLocal(await Bun.file(flags.local).json()) : undefined;
  if (local && !local.ok) return local;
  const capabilities = flags.capabilities ? validateCapabilities(await Bun.file(flags.capabilities).json()) : undefined;
  if (capabilities && !capabilities.ok) return capabilities;
  const navigation = capabilities?.value.navigation;
  try {
    return {
      ok: true,
      text: generateElementsSchema(catalog, {
        ...(local ? { local: local.value } : {}),
        ...(navigation ? { navigation } : {}),
        ...(flags.strict ? { strict: true } : {}),
        ...(flags.depth === undefined ? {} : { depth: flags.depth }),
      }),
    };
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors, exit: 1 };
    throw error;
  }
}

type GenOutput = { ok: true; text: string } | { ok: false; errors: readonly unknown[]; exit?: number };

/** The text the selected `gen` mode writes, or the errors of the documents it read. */
async function genOutput(catalog: Catalog, gen: ReturnType<typeof genFlags>): Promise<GenOutput> {
  if (gen.template) return templateSchema(catalog, gen);
  if (gen.digest) return digest(catalog, gen);
  if (gen.elements) return elementsSchema(catalog, gen);
  const text = gen.implementations ? generateDefinitions(catalog) : generate(catalog);
  return { ok: true, text };
}

/** Every command's usage, for no command or an unknown one. */
const usage = [
  "Usage: liveframe <command>",
  genUsage,
  checkUsage,
  checkPackagesUsage,
  migrateUsage,
  captureUsage,
  mcpUsage,
].join("\n");

async function main(args: string[]): Promise<number> {
  if (args[0] === "mcp") return mcpCommand(args.slice(1));
  if (args[0] === "check-packages") return checkPackagesCommand(args.slice(1));
  if (args[0] === "check") return checkCommand(args.slice(1));
  if (args[0] === "migrate") return migrateCommand(args.slice(1));
  if (args[0] === "preview" && args[1] === "capture") return previewCapture(args.slice(2));
  if (args[0] !== "gen") throw new Error(usage);
  const [command, catalogPath, ...flags] = args;
  const gen = genFlags(flags);
  const { out, check } = gen;
  if (command !== "gen" || !catalogPath || !out) throw new Error(genUsage);
  const catalog = validateCatalog(await Bun.file(catalogPath).json());
  if (!catalog.ok) {
    console.error(JSON.stringify(catalog.errors, null, 2));
    return 2;
  }
  const generated = await genOutput(catalog.value, gen);
  if (!generated.ok) {
    console.error(JSON.stringify(generated.errors, null, 2));
    return generated.exit ?? 2;
  }
  const expected = generated.text;
  if (check) {
    const file = Bun.file(out);
    if (!(await file.exists())) {
      console.error(`Generated output missing: ${out}`);
      return 1;
    }
    const actual = await file.text();
    if (actual === expected) return 0;
    const before = actual.split("\n");
    const after = expected.split("\n");
    const line =
      Array.from({ length: Math.max(before.length, after.length) }, (_, i) => i).find((i) => before[i] !== after[i]) ??
      0;
    console.error(
      `Generated output drift: ${out}, first difference at line ${line + 1}\n- ${before[line] ?? "<end>"}\n+ ${after[line] ?? "<end>"}`,
    );
    return 1;
  }
  await Bun.write(out, expected);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(JSON.stringify([{ kind: "invalid-document", pointer: "", message: errorMessage(error) }], null, 2));
  process.exitCode = 2;
}
