#!/usr/bin/env bun
/**
 * Operator side of the 0.5.0 agent acceptance paths (plans 039, 054, 055, 056 Task 7): catalog digests, element checks
 * and data-bound streaming against the host in the current directory (its `app.ts` exports `catalog` and
 * `capabilities`). The agent never sees this file's source outside its host workspace.
 *
 *   bun digest-run.ts digest --out <dir> [--index] [--kinds a,b] [--budget <n>]
 *   bun digest-run.ts check <answer.json>
 *   bun digest-run.ts stream <document.json> [--manifest stream/ephemeral.manifest.json] [--chunk 128]
 *                       [--source-url http://127.0.0.1:3300/preview-source]
 *   bun digest-run.ts <command> ... --host <dir>   # default: the current directory
 */
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  bindSources,
  type Capabilities,
  type Catalog,
  compileValidator,
  type Json,
  type Result,
  validateManifest,
} from "@arnilo/liveframe";
import { ephemeralManifest, renderElements, streamElements } from "@arnilo/liveframe/sdk";
import { generateDigest } from "@arnilo/liveframe/sdk/gen";
import { obj, str } from "@arnilo/liveframe";

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const argv = process.argv.slice(2);
const option = (name: string, fallback?: string) => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : fallback;
};

const host = resolve(option("--host", process.cwd()) ?? ".");
const app = (await import(pathToFileURL(join(host, "app.ts")).href)) as {
  catalog: Catalog;
  capabilities: Capabilities;
};
const { catalog, capabilities } = app;
const valueFlags = new Set(["--host", "--out", "--kinds", "--budget", "--manifest", "--chunk", "--source-url"]);
const positional: string[] = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i]?.startsWith("--")) {
    if (valueFlags.has(argv[i] ?? "")) i++;
  } else if (argv[i] !== undefined) positional.push(argv[i] ?? "");
}
const [mode, arg, third] = positional;

type StreamNode = {
  readonly kind?: string;
  readonly props?: Readonly<Record<string, Json>>;
  readonly children?: readonly StreamNode[];
};
function nodesOf(node: StreamNode): StreamNode[] {
  return [node, ...(node.children ?? []).flatMap(nodesOf)];
}

function textValues(tree: { root: StreamNode }): string[] {
  return nodesOf(tree.root).flatMap((node) =>
    node.props ? Object.values(node.props).filter((value): value is string => typeof value === "string") : [],
  );
}

if (mode === "digest") {
  const out = option("--out") ?? arg ?? third;
  if (!out) throw new Error("usage: digest-run.ts digest --out <dir> [--index] [--kinds a,b] [--budget n]");
  const index = argv.includes("--index");
  const kindsArg = option("--kinds");
  const budget = option("--budget");
  const kinds = kindsArg?.split(",").filter(Boolean);
  const text = generateDigest(catalog, {
    capabilities,
    ...(budget === undefined ? { budget: 24_000 } : { budget: Number(budget) }),
    ...(index ? { index: true } : {}),
    ...(kinds === undefined ? {} : { kinds }),
  });
  await mkdir(out, { recursive: true });
  await Bun.write(join(out, "catalog.digest.md"), text);
  console.log(`Wrote ${join(out, "catalog.digest.md")}`);
} else if (mode === "check" && arg) {
  const text = await Bun.file(arg).text();
  const local = obj({ q: str({ maxLength: 80 }) });
  const validator = compileValidator({
    catalog,
    capabilities,
    manifest: ephemeralManifest({
      catalogId: catalog.catalogId,
      actions: ["tasks.claim"],
      local,
      initialLocal: { q: "" },
    }),
  });
  const rendered = renderElements(JSON.parse(text), { validator, surfaceId: "agent-digest", revision: 1 });
  if (!rendered.ok) {
    console.log(JSON.stringify({ ok: false, errors: rendered.errors }, null, 2));
    process.exit(1);
  }
  // The same text streamed in 64-character chunks gives the same final tree.
  const stream = streamElements({ validator, surfaceId: "agent-digest", revision: 0 });
  let drawn = 0;
  for (let i = 0; i < text.length; i += 64) {
    stream.push(text.slice(i, i + 64));
    if (stream.take()) drawn++;
  }
  const streamed = stream.end();
  const tree = rendered.value;
  const nodes = nodesOf(tree.root);
  console.log(
    JSON.stringify(
      {
        ok: true,
        nodes: nodes.length,
        kinds: [...new Set(nodes.map((node) => node.kind))],
        streamedTrees: drawn,
        streamEqualsRender: streamed.ok && JSON.stringify(streamed.value.root) === JSON.stringify(tree.root),
      },
      null,
      2,
    ),
  );
} else if (mode === "stream" && arg) {
  const manifestFile = resolve(host, option("--manifest", "stream/ephemeral.manifest.json") ?? "");
  const manifest = valid(validateManifest(await Bun.file(manifestFile).json(), { catalog, capabilities }));
  const chunkSize = Number(option("--chunk", "128"));
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new Error("--chunk must be a positive integer");
  const sourceUrl =
    option("--source-url", "http://127.0.0.1:3300/preview-source") ?? "http://127.0.0.1:3300/preview-source";
  const bound = bindSources(manifest, capabilities, { state: manifest.initialState ?? {} });
  if (!bound.ok) {
    console.log(JSON.stringify({ ok: false, stage: "bindSources", errors: bound.errors }, null, 2));
    process.exit(1);
  }
  const data: Record<string, Json> = {};
  for (const [alias, call] of Object.entries(bound.value)) {
    const response = await fetch(sourceUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(call),
    });
    if (!response.ok) throw new Error(`Source ${call.source} returned ${response.status}`);
    data[alias] = (await response.json()) as Json;
  }
  const validator = compileValidator({ catalog, capabilities, manifest });
  const document = await Bun.file(arg).text();
  const stream = streamElements({
    validator,
    surfaceId: "acceptance-stream",
    revision: 1,
    bound: { data },
    onInvalid: "continue",
  });
  const reports: { chunk: number; changed: boolean; errors: unknown }[] = [];
  let drawn = 0;
  for (let offset = 0; offset < document.length; offset += chunkSize) {
    const pushed = stream.push(document.slice(offset, offset + chunkSize));
    if (!pushed.ok) {
      reports.push({ chunk: offset, changed: false, errors: pushed.errors });
      break;
    }
    if (pushed.value.errors?.length)
      reports.push({ chunk: offset, changed: pushed.value.changed, errors: pushed.value.errors });
    if (stream.take()) drawn++;
  }
  const end = stream.end();
  if (reports.length) console.log(JSON.stringify({ chunkErrors: reports }, null, 2));
  if (!end.ok) {
    console.log(JSON.stringify({ ok: false, stage: "end", errors: end.errors, drawn }, null, 2));
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        drawn,
        nodes: nodesOf(end.value.root).length,
        texts: textValues(end.value),
        boundDocumentBytes: document.length,
      },
      null,
      2,
    ),
  );
} else {
  throw new Error(
    "usage: digest-run.ts digest --out <dir> [--index] [--kinds a,b] | check <answer.json> | stream <document.json> [--manifest <file>] [--chunk <n>] [--source-url <url>]",
  );
}
