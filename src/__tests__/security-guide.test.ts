import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pack, type WidgetPackage } from "@arnilo/liveframe/pack";
import { loadPlacement, memoryStore, type Placement, verifiedPackages } from "@arnilo/liveframe/store";
import { int, obj, type Result, validateCapabilities, validateCatalog } from "../index.ts";
import capabilitiesDoc from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

const root = resolve(import.meta.dir, "../..");
// The one citation form: a link to a test file on `main`, then the test's name in backticks.
const CITATION = /\]\(https:\/\/github\.com\/ashiqrniloy\/liveframe\/blob\/main\/([^)#\s]+)\), `([A-Za-z0-9_]+)`/g;
const GUIDES = ["docs/security.md", "docs/security-checklist.md"];

function read(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

function citations(text: string): { path: string; name: string }[] {
  return [...text.matchAll(CITATION)].map(([, path, name]) => ({ path: path as string, name: name as string }));
}

// `test("name"`, `test.each([...])("name (%i …)"` or `test(\`name (${engine})\``.
function declaresTest(source: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\btest(?:\\.each\\([^)]*\\))?\\(\\s*(["\`])${escaped}(?:\\1| )`).test(source);
}

test("security_guide_citations_name_existing_tests", () => {
  let checked = 0;
  for (const guide of GUIDES) {
    if (!existsSync(resolve(root, guide))) continue;
    for (const { path, name } of citations(read(guide))) {
      expect(existsSync(resolve(root, path)), `${guide} cites a missing file ${path}`).toBe(true);
      expect(declaresTest(read(path), name), `${guide} cites ${name}, which ${path} does not declare`).toBe(true);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(0);
});

test("security_guide_corrections_each_cite_a_test", () => {
  const paragraphs = read("docs/security.md").split(/\n\s*\n/);
  for (const marker of ["`limits.steps`", "`hash-mismatch`", "A2UI document"]) {
    const holding = paragraphs.filter((paragraph) => paragraph.includes(marker));
    expect(holding.length, `no paragraph mentions ${marker}`).toBeGreaterThan(0);
    for (const paragraph of holding)
      expect(citations(paragraph).length, `a paragraph about ${marker} cites no test:\n${paragraph}`).toBeGreaterThan(
        0,
      );
  }
});

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const options = {
  catalog: value(validateCatalog(catalogDoc)),
  capabilities: value(validateCapabilities(capabilitiesDoc)),
};
const manifest = {
  format: "liveframe-manifest/1",
  id: "counter",
  version: "1",
  catalogId: options.catalog.catalogId,
  params: obj({}),
  state: obj({ count: int() }),
  initialState: { count: 0 },
  context: obj({}),
  sources: {},
  actions: [],
};
const packWith = (code: string) =>
  value(
    pack(
      {
        files: { "entry.ts": code },
        entry: "entry.ts",
        manifest,
        scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
      },
      options,
    ),
  );
const placement: Placement = { id: "home", slot: "main", widget: { id: "counter", version: "1" }, params: {} };

test("hash_mismatch_detects_a_stale_hash_and_not_a_recomputed_one", async () => {
  const original = packWith("export default () => null;");
  const store = memoryStore();
  await store.putPackage(original);
  await store.putPlacement(placement);
  const verified = verifiedPackages();
  expect(value(await loadPlacement(store, "home", options, { verified })).package.hash).toBe(original.hash);
  const serving = (pkg: WidgetPackage) => ({ ...store, getPackage: async () => pkg });

  // Content changed under its old `hash` field: corruption or a careless edit is caught.
  const stale: WidgetPackage = { ...original, code: `${original.code}\n// edited`, hash: original.hash };
  const caught = await loadPlacement(serving(stale), "home", options, { verified });
  expect(caught.ok).toBe(false);
  if (!caught.ok) expect(caught.errors).toContainEqual(expect.objectContaining({ kind: "hash-mismatch" }));

  // Different content under the same id@version with its hash recomputed: an unpinned placement
  // accepts it, and a placement pinned to the approved hash refuses it (LF-19).
  const substituted = packWith('export default () => null; // "substituted"');
  expect(substituted.hash).not.toBe(original.hash);
  const accepted = value(await loadPlacement(serving(substituted), "home", options, { verified }));
  expect(accepted.package.hash).toBe(substituted.hash);
  const pinned = {
    ...serving(substituted),
    getPlacement: async () => ({ ...placement, widget: { ...placement.widget, hash: original.hash } }),
  };
  const refused = await loadPlacement(pinned, "home", options, { verified });
  expect(refused.ok).toBe(false);
  if (!refused.ok)
    expect(refused.errors).toContainEqual(expect.objectContaining({ kind: "hash-mismatch", pointer: "/widget/hash" }));
});

const REQUEST = "https://github.com/ashiqrniloy/liveframe/blob/main/plans/requests/synapta-0.4.0-requests.md#lf-";

function checklistRows(): string[][] {
  return read("docs/security-checklist.md")
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2) // the header and the separator
    .map((line) =>
      line
        .slice(1, -1)
        .split(" | ")
        .map((cell) => cell.trim()),
    );
}

test("checklist_rows_each_link_a_test_or_a_request", () => {
  const rows = checklistRows();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row, `a row does not have four cells: ${row.join(" | ")}`).toHaveLength(4);
    const proof = row[3] as string;
    expect(citations(proof).length > 0 || proof.includes(REQUEST), `${row[0]} links no test or request`).toBe(true);
    // A row whose proof is only a request says the library does not check it.
    if (citations(proof).length === 0) expect(row[1]).toContain("Not checked by the library");
  }
});

test("checklist_names_every_duty_the_request_lists", () => {
  const concerns = checklistRows().map((row) => row[0]);
  for (const duty of [
    "Server-side confirmation",
    "double submits",
    "Cross-site request forgery",
    "Keying `Served` and action statuses per viewer session",
    "literal action arguments",
    "Image and link hosts",
    "Personal data in trees, patches and events",
  ])
    expect(
      concerns.some((concern) => concern?.includes(duty)),
      `no row for ${duty}`,
    ).toBe(true);
});

test("checklist_is_linked_from_the_readme_and_the_host_guide", () => {
  expect(read("README.md")).toContain("](docs/security-checklist.md)");
  expect(read("docs/host.md")).toContain("](security-checklist.md)");
  expect(read("docs/security.md")).toContain("](security-checklist.md)");
});

test("security_guide_csp_example_matches_url_hosts", () => {
  const section = read("docs/security.md").split("## Image, link and connection policy")[1]?.split("\n## ")[0] ?? "";
  const block = (language: string) => new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``).exec(section)?.[1] ?? "";
  const urlHosts: unknown = JSON.parse(/const urlHosts = (\[[^\]]*\]);/.exec(block("ts"))?.[1] ?? "null");
  expect(Array.isArray(urlHosts) && urlHosts.length > 0).toBe(true);
  const policy = /^Content-Security-Policy: (.+)$/m.exec(block("http"))?.[1] ?? "";
  const directives = new Map(
    policy.split(";").map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources] as const;
    }),
  );
  for (const name of ["img-src", "connect-src"]) {
    const sources = directives.get(name) ?? [];
    expect(sources).toContain("'self'");
    // Each host source is `https://<entry>`, and together they are exactly the documented `urlHosts`.
    const hosts = sources.filter((source) => source !== "'self'").map((source) => source.replace(/^https:\/\//, ""));
    expect(hosts, name).toEqual(urlHosts as string[]);
  }
});
