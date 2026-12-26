import { expect, test } from "bun:test";
import type { CaptureBackend } from "@arnilo/liveframe/preview/capture";
import { memoryStore, type Placement } from "@arnilo/liveframe/store";
import register from "../../scripts/release/api/register-0.3.0.json" with { type: "json" };
import register050 from "../../scripts/release/api/register-0.5.0.json" with { type: "json" };
import a2uiRegister050 from "../../scripts/release/api/register-0.5.0-a2ui.json" with { type: "json" };
import runnerRegister050 from "../../scripts/release/api/register-0.5.0-runner-quickjs.json" with { type: "json" };
import starterRegister050 from "../../scripts/release/api/register-0.5.0-starter.json" with { type: "json" };
import { readApiSurface } from "../../scripts/release/api-surface.ts";
import { captureOnce, scopedState } from "./fixtures/migration-0.2.ts";

const guide = new URL("../../docs/migration-0.2.md", import.meta.url);
const fixture = new URL("./fixtures/migration-0.2.ts", import.meta.url);

const guide03 = new URL("../../docs/migration-0.3.md", import.meta.url);
const guide04 = new URL("../../docs/migration-0.4.md", import.meta.url);
const guide05 = new URL("../../docs/migration-0.5.md", import.meta.url);
const guide06 = new URL("../../docs/migration-0.6.md", import.meta.url);
const root = new URL("../../", import.meta.url).pathname;

type Entry = { change: string; migration?: string };

/** The `### ` entries under one `## ` section of the 0.3 guide, by heading. */
function entries(markdown: string, section: string): Map<string, string> {
  const body = markdown.split(`\n## ${section}\n`)[1]?.split(/\n## /)[0] ?? "";
  const found = new Map<string, string>();
  for (const part of body.split(/^### /m).slice(1)) {
    const newline = part.indexOf("\n");
    found.set(part.slice(0, newline).trim(), part.slice(newline + 1));
  }
  return found;
}

/** Every registered break has a heading under "Breaking changes", and every heading there has a break. */
async function checkBreaks(guide: URL, entriesOfRegister: readonly Entry[]): Promise<void> {
  const markdown = await Bun.file(guide).text();
  expect(markdown).toContain("\n## Breaking changes\n");
  const breaking = entries(markdown, "Breaking changes");
  const registered = new Set<string>();
  for (const entry of entriesOfRegister) {
    if (entry.change !== "changed" && entry.change !== "removed") continue;
    expect(entry.migration, "a break names its migration heading").toBeTruthy();
    registered.add(entry.migration as string);
  }

  // Register to guide: every break has a heading with before, after, a sample and a checklist.
  for (const heading of registered) {
    const section = breaking.get(heading);
    expect(section, `no "### ${heading}" under Breaking changes`).toBeDefined();
    for (const text of ["Before", "After", "```", "Adopter checklist"]) expect(section, heading).toContain(text);
  }
  // Guide to register: a heading under Breaking changes that no break names is documentation drift.
  for (const heading of breaking.keys()) expect(registered.has(heading), `unregistered heading: ${heading}`).toBe(true);
}

test("every_break_has_a_migration_entry", () => checkBreaks(guide03, register as Entry[]));

/** A fenced `ts`/`tsx` sample, with the heading it sits under. */
function samples(markdown: string): { heading: string; lang: string; code: string }[] {
  const found: { heading: string; lang: string; code: string }[] = [];
  let heading = "";
  for (const part of markdown.split(/^(### .*)$/m)) {
    if (part.startsWith("### ")) heading = part.slice(4).trim();
    for (const match of part.matchAll(/^```(tsx?)\n([\s\S]*?)^```/gm)) {
      found.push({ heading, lang: match[1] as string, code: match[2] as string });
    }
  }
  return found;
}

async function checkSamples(guide: URL, minimum: number): Promise<void> {
  const found = samples(await Bun.file(guide).text());
  expect(found.length).toBeGreaterThanOrEqual(minimum);

  // A sample must parse as TypeScript or TSX, and every name it imports from a package subpath must be an
  // export of the checkout. Free names stand for the reader's own variables.
  const surface = (await readApiSurface(root)).exports;
  const failures: string[] = [];
  for (const { heading, lang, code } of found) {
    try {
      new Bun.Transpiler({ loader: lang as "ts" | "tsx" }).transformSync(code);
    } catch (error) {
      failures.push(`${heading}: does not parse: ${String(error).split("\n")[0]}`);
      continue;
    }
    for (const match of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"@arnilo\/liveframe(\/[^"]*)?"/g)) {
      const exports = surface[match[2] ? `.${match[2]}` : "."];
      if (!exports) failures.push(`${heading}: no subpath ${match[2] ?? "."}`);
      for (const part of (match[1] ?? "").split(",")) {
        const name =
          part
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0] ?? "";
        if (name && !exports?.[name]) failures.push(`${heading}: ${name} is not exported from ${match[2] ?? "."}`);
      }
    }
  }
  expect(failures).toEqual([]);
}

test("every_migration_sample_compiles", () => checkSamples(guide03, 11), 30000);
test("every_0_4_migration_sample_compiles", () => checkSamples(guide04, 1), 30000);

const registers050 = [register050, starterRegister050, runnerRegister050, a2uiRegister050].flat() as (Entry & {
  name: string;
})[];

test("migration_0_5_guide_is_structured", () => checkBreaks(guide05, registers050));
test("every_0_5_migration_sample_compiles", () => checkSamples(guide05, 15), 30000);
test("every_0_6_migration_sample_compiles", () => checkSamples(guide06, 3), 30000);

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces as hyphens. */
const anchor = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

test("every_0_5_break_has_a_migration_heading_and_a_changelog_line", async () => {
  const changelog = await Bun.file(new URL("CHANGELOG.md", new URL("../../", import.meta.url))).text();
  const section = changelog.split("\n## 0.5.0 ")[1]?.split("\n## ")[0] ?? "";
  const changed = section.split("\nChanged:\n")[1]?.split(/\n[A-Z][a-z ]+:\n/)[0] ?? "";
  expect(changed).not.toBe("");
  const missing: string[] = [];
  for (const entry of registers050) {
    // A member reference such as `HostWiring.admit` names its declaration too.
    if (![`\`${entry.name}\``, `\`${entry.name}.`].some((form) => section.includes(form))) missing.push(entry.name);
    if (entry.change !== "changed" && entry.change !== "removed") continue;
    // Its heading exists (migration_0_5_guide_is_structured) and a Changed line links it.
    const link = `docs/migration-0.5.md#${anchor(entry.migration ?? "")}`;
    if (!changed.includes(link)) missing.push(`${entry.name}: no Changed line links ${link}`);
  }
  expect(missing).toEqual([]);
});

/** One exported function of the fixture, exactly as the guide prints it. */
async function sample(name: string): Promise<string> {
  const source = await Bun.file(fixture).text();
  const start = source.indexOf(`export async function ${name}`);
  const end = source.indexOf("\n}\n", start) + 3;
  return source.slice(start, end).trimEnd();
}

test("migration_guide_examples_run", async () => {
  const markdown = await Bun.file(guide).text();
  for (const name of ["scopedState", "captureOnce"]) {
    expect(markdown, name).toContain(["```ts", await sample(name), "```"].join("\n"));
  }

  // The guide's store sample: two viewers, one shared state, deletion removes both.
  const placement: Placement = { id: "home", slot: "main", widget: { id: "w", version: "1" }, params: {} };
  const stored = await scopedState(memoryStore(), placement, { filter: "all" });
  expect(stored.shared).toEqual({ filter: "all" });
  expect(stored.mine).toEqual({ filter: "all" });
  expect(stored.afterDelete).toBeUndefined();

  // The guide's capture sample, driven by a backend that needs no browser.
  const backend: CaptureBackend<number> = {
    open: async () => ({
      waitReady: async () => {},
      axes: async () => ({ scenarios: ["ready"], widths: [320], themes: ["acme"], designSystems: ["default"] }),
      cells: async () => [
        { handle: 1, scenario: "ready", width: 320, theme: "acme", designSystem: "default", errors: [] },
      ],
      screenshot: async () => new Uint8Array([1, 2, 3]),
      ariaSnapshot: async () => null,
      close: async () => {},
    }),
  };
  const captured = await captureOnce("http://preview.test/", backend);
  expect(captured.index.cells).toHaveLength(1);
  expect(captured.files.has("index.json")).toBe(true);
  expect([...captured.files.keys()].some((name) => name.endsWith(".png"))).toBe(true);
});
