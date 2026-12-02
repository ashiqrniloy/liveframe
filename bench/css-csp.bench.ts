import { strict as assert } from "node:assert";
import { chromium, firefox, webkit } from "playwright";
import { proofSheets } from "../proof/css/sheets.ts";
import { slotClass, styleDeclarations } from "../src/css/index.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import capabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "../src/__tests__/fixtures/widgets/index.ts";
import { type Catalog, compileValidator, type UiNode, type UiTree } from "../src/index.ts";
import { render } from "../src/sdk/render.ts";
import { median } from "./stats.ts";

// Plan 048 Task 12 (`plans/evidence/048-strict-csp-evaluation.md`): today's inline layout output against two
// class-and-sheet routes a strict style policy admits. Prototype only; nothing here is exported or gated.
//   bun --conditions liveframe:source bench/css-csp.bench.ts [--runs <n>]
// Routes:
//   inline   - today: `style` attributes (server) or CSSOM property writes (client).
//   atomic   - one class per distinct declaration, `lf_a_<hash>`, and one sheet of the declarations a tree uses.
//   per-node - one class per styled node, `lf_n_<hash of surface and node id>`, and one rule per node.
const runsFlag = Bun.argv.indexOf("--runs");
const RUNS = runsFlag >= 0 ? Number(Bun.argv[runsFlag + 1]) : 200;
const CLIENT_RUNS = 15;
const PATCHES = 200;
const NODE_CAP = 5000;

const read = (name: string) =>
  Bun.file(new URL(`../src/__tests__/fixtures/proof/${name}.json`, import.meta.url)).json();
const catalog: Catalog = await read("catalog");
const agentHome: UiTree = await read("agent-home.tree");

type Route = "inline" | "atomic" | "per-node";
const ROUTES: readonly Route[] = ["inline", "atomic", "per-node"];
/** One drawn element: its classes (recipe, style-prop and route classes) and, for inline, its declarations. */
type Drawn = { c: string; s?: readonly (readonly [string, string])[]; k: Drawn[] };
/** `markup` is the route's own text in the HTML: the `style` attributes, or the added class tokens. */
type Output = { root: Drawn; markup: string; sheet: string };

const bytes = (text: string) => new TextEncoder().encode(text).length;
const kebab = (name: string) => (name.startsWith("--") ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
const attributeText = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
/** FNV-1a, 32 bits, base 36: a class name derived from validated output, never from tree text. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
// A shorthand has fewer hyphens than its longhands (`padding` < `padding-inline` < `padding-inline-end`), so this
// order keeps a node's shorthand before its longhand, as its inline declaration order does.
const cascadeOrder = (a: string, b: string) =>
  a.split("-").length - b.split("-").length || (a < b ? -1 : a > b ? 1 : 0);

function project(tree: UiTree, route: Route, installed: Catalog = catalog): Output {
  const markup: string[] = [];
  const atoms = new Set<string>();
  const rules: string[] = [];
  const walk = (node: UiNode): Drawn => {
    const definition = installed.definitions.find((entry) => entry.kind === node.kind);
    const { style, classes } = styleDeclarations(node.style ?? {}, installed);
    const declarations = Object.entries(style).map(([name, value]) => [kebab(name), value] as const);
    const own = [slotClass(node.kind, node.variant ?? definition?.defaultVariant ?? "default", "root"), ...classes];
    const k = (node.children ?? []).map(walk);
    if (declarations.length === 0) return { c: own.join(" "), k };
    if (route === "inline") {
      const attribute = ` style="${attributeText(declarations.map(([name, value]) => `${name}:${value}`).join(";"))}"`;
      markup.push(attribute);
      return { c: own.join(" "), s: declarations, k };
    }
    if (route === "atomic") {
      for (const [name, value] of declarations) {
        const atom = `lf_a_${hash(`${name}:${value}`)}`;
        atoms.add(`${name}:${value}\u0000${atom}`);
        own.push(atom);
        markup.push(` ${atom}`);
      }
      return { c: own.join(" "), k };
    }
    const cls = `lf_n_${hash(`${tree.surfaceId}\u0000${node.id}`)}`;
    rules.push(`.${cls}{${declarations.map(([name, value]) => `${name}:${value}`).join(";")}}`);
    own.push(cls);
    markup.push(` ${cls}`);
    return { c: own.join(" "), k };
  };
  const root = walk(tree.root);
  const sheet =
    route === "atomic"
      ? [...atoms]
          .map((entry) => entry.split("\u0000") as [string, string])
          .sort(([a], [b]) => cascadeOrder(a, b))
          .map(([declaration, atom]) => `.${atom}{${declaration}}`)
          .join("\n")
      : rules.join("\n");
  return { root, markup: markup.join(""), sheet };
}

/** Agent-home's root, repeated under one stack until the tree holds exactly `limit` nodes (style workload only). */
function capped(limit: number): UiTree {
  let count = 1;
  const copy = (node: UiNode, prefix: string): UiNode | undefined => {
    if (count >= limit) return undefined;
    count++;
    const children = (node.children ?? []).map((child) => copy(child, prefix)).filter((child) => !!child);
    return { ...node, id: `${prefix}${node.id}`, ...(node.children ? { children } : {}) };
  };
  const children: UiNode[] = [];
  for (let i = 0; count < limit; i++) children.push(copy(agentHome.root, `c${i}/`) as UiNode);
  return { ...agentHome, root: { id: "root", kind: "stack", props: {}, children } };
}
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, c) => n + countNodes(c), 0);
const trees = { "agent-home": agentHome, [`cap-${NODE_CAP}`]: capped(NODE_CAP) } as Record<string, UiTree>;
assert.equal(countNodes(agentHome.root), 679);
assert.equal(countNodes(trees[`cap-${NODE_CAP}`]?.root as UiNode), NODE_CAP);

console.log("## Bytes, determinism and server cost (route-specific output only)");
const outputs: Record<string, Record<Route, Output>> = {};
for (const [name, tree] of Object.entries(trees)) {
  outputs[name] = {} as Record<Route, Output>;
  for (const route of ROUTES) {
    const output = project(tree, route);
    // A fresh catalog object misses every cache: the output depends on the tree and catalog only.
    const again = project(tree, route, structuredClone(catalog));
    assert.equal(JSON.stringify(again), JSON.stringify(output), `${name}/${route} is not deterministic`);
    for (let i = 0; i < 20; i++) project(tree, route);
    const samples = Array.from({ length: RUNS }, () => {
      const start = performance.now();
      project(tree, route);
      return performance.now() - start;
    });
    outputs[name][route] = output;
    const gzip = (text: string) => (text ? Bun.gzipSync(text).length : 0);
    console.log(
      `${name} ${route}: markup ${bytes(output.markup)} B (${gzip(output.markup)} B gzip); sheet ${bytes(output.sheet)} B (${gzip(output.sheet)} B gzip), ${output.sheet ? output.sheet.split("\n").length : 0} rules; server ${median(samples).toFixed(3)} ms; sha ${Bun.hash(output.sheet + JSON.stringify(output.root)).toString(36)}`,
    );
  }
}

console.log("## Cacheability across revisions (agent-home, one row's status per revision)");
const fixture = proofWidgets.find((entry) => entry.name === "agent-home");
const scenario = fixture?.scenarios.find((entry) => entry.name === "ready");
assert(fixture && scenario, "agent-home/ready fixture missing");
const validator = compileValidator({ catalog, capabilities, manifest: fixture.manifest });
const revisions = Array.from({ length: 51 }, (_, index) => {
  const data = structuredClone(scenario.data);
  const rows = data.groups.find((group) => group.id === "tasks")?.pages[0]?.rows ?? [];
  const row = rows[index % rows.length];
  assert(row, "revision row missing");
  row.rowStatus = index % 2 === 0 ? "overdue" : "done";
  const result = render(fixture.widget, { ...scenario, data }, { validator, surfaceId: "csp", revision: index });
  assert(result.ok, JSON.stringify(!result.ok && result.errors));
  return result.value;
});
for (const route of ROUTES) {
  const projected = revisions.map((tree) => project(tree, route));
  const sheets = new Set(projected.map((output) => output.sheet));
  const markups = new Set(projected.map((output) => JSON.stringify(output.root)));
  console.log(
    `${route}: ${sheets.size} distinct sheets, ${markups.size} distinct class/style outputs over 51 revisions`,
  );
}
// A revision that changes one node's style: what each route must send again.
const restyled = structuredClone(agentHome);
const findGap = (node: UiNode): UiNode | undefined =>
  typeof node.style?.gap === "string" ? node : (node.children ?? []).map(findGap).find((found) => !!found);
const gapNode = findGap(restyled.root) as UiNode;
gapNode.style = { ...gapNode.style, gap: gapNode.style?.gap === "space.4" ? "space.2" : "space.4" };
for (const route of ROUTES) {
  const before = outputs["agent-home"]?.[route] as Output;
  const after = project(restyled, route);
  console.log(
    `one-node style change, ${route}: sheet ${after.sheet === before.sheet ? "unchanged" : `changed (${bytes(after.sheet) - bytes(before.sheet)} B)`}; markup ${bytes(after.markup) - bytes(before.markup)} B`,
  );
}
// Atoms another tree reuses from agent-home's sheet: what one sheet cached across a catalog's trees would save.
const atomsOf = (tree: UiTree) => new Set(project(tree, "atomic").sheet.split("\n").filter(Boolean));
const homeAtoms = atomsOf(agentHome);
const union = new Set(homeAtoms);
for (const name of ["core-queue.full", "git-status", "rack-module"]) {
  const atoms = atomsOf(await read(`${name}.tree`));
  for (const atom of atoms) union.add(atom);
  const shared = [...atoms].filter((atom) => homeAtoms.has(atom)).length;
  console.log(`atomic: ${name} uses ${atoms.size} atoms, ${shared} already in agent-home's sheet`);
}
console.log(
  `atomic: union of the four proof trees ${union.size} atoms, ${bytes([...union].join("\n"))} B; agent-home alone ${homeAtoms.size}`,
);

console.log("## Client apply and one-node patch");
// The target is the first node with a scalar `gap`; the patch toggles it between its value and space.4.
function patchTarget(root: Drawn) {
  const order: Drawn[] = [];
  const walk = (drawn: Drawn) => {
    order.push(drawn);
    drawn.k.forEach(walk);
  };
  walk(root);
  const index = order.findIndex((drawn) => drawn.s?.some(([name]) => name === "gap"));
  const from = order[index]?.s?.find(([name]) => name === "gap")?.[1] as string;
  return { index, from, to: from === "var(--lf-v-space_4)" ? "var(--lf-v-space_2)" : "var(--lf-v-space_4)" };
}
const server = await browserHost(new URL("./css-csp-client.tsx", import.meta.url).pathname, proofSheets, true);
try {
  for (const [engineName, engine] of [
    ["chromium", chromium],
    ["webkit", webkit],
    ["firefox", firefox],
  ] as const) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto(server.url.href);
      await page.waitForFunction(() => !!window.cspBench);
      for (const name of Object.keys(trees)) {
        const target = patchTarget(outputs[name]?.inline.root as Drawn);
        const computed: Record<string, string> = {};
        const line: string[] = [];
        for (const route of ROUTES) {
          const output = outputs[name]?.[route] as Output;
          const result = await page.evaluate(
            ([route, payload, target, runs, patches]) => window.cspBench.measure(route, payload, target, runs, patches),
            [route, JSON.stringify(output), target, CLIENT_RUNS, PATCHES] as const,
          );
          computed[route] = result.computed;
          line.push(
            `${route} mount ${median(result.mountMs).toFixed(2)} ms, patch ${(result.patchMs * 1000).toFixed(1)} µs`,
          );
        }
        assert.equal(computed.atomic, computed.inline, `${engineName} ${name}: atomic computed styles differ`);
        assert.equal(computed["per-node"], computed.inline, `${engineName} ${name}: per-node computed styles differ`);
        console.log(`${engineName} ${name}: ${line.join("; ")}; computed styles equal across routes`);
      }
      assert.equal(errors.length, 0, errors.join("\n"));
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.stop(true);
}
