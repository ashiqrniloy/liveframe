import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import manifest from "../../package.json" with { type: "json" };
import { packageDirs, readManifest } from "../../scripts/release/packages.ts";

const root = new URL("../../", import.meta.url);

function plannedExports(markdown: string, exported: Set<string>): string[] {
  return markdown
    .split(/(?<=[.!?])\s+|\n\s*\n/)
    .filter(
      (sentence) =>
        /\bplanned\b/i.test(sentence) &&
        [...sentence.matchAll(/[A-Za-z_$][\w$]*/g)].some(([name]) => exported.has(name)),
    );
}

test("wording_check_matches_export_names_in_the_same_sentence", () => {
  const exported = new Set(["implement", "Preview"]);
  expect(plannedExports("The planned `implement(definition, Component)` binds it.", exported)).toHaveLength(1);
  expect(plannedExports("`Preview` remains planned.", exported)).toHaveLength(1);
  expect(plannedExports("`implement()` ships. More features are planned.", exported)).toEqual([]);
  expect(plannedExports("A planned implementation guide.", exported)).toEqual([]);
});

test("shipped_docs_never_call_exports_planned", async () => {
  const exported = new Set<string>();
  for (const entry of Object.values(manifest.exports)) {
    if (typeof entry === "string") continue; // JSON Schema assets have no module exports.
    const module = await import(new URL(entry["liveframe:source"], root).href);
    for (const name of Object.keys(module)) exported.add(name);
  }
  expect(exported.has("implement")).toBe(true);

  // The normative spec also describes future work; the guides describe shipped APIs.
  const files = [
    "README.md",
    ...(await readdir(new URL("docs/", root)))
      .filter((name) => name.endsWith(".md") && name !== "spec.md")
      .map((name) => `docs/${name}`),
  ];
  const stale: string[] = [];
  for (const file of files) {
    const markdown = await Bun.file(new URL(file, root)).text();
    for (const sentence of plannedExports(markdown, exported)) stale.push(`${file}: ${sentence.trim()}`);
  }
  expect(stale).toEqual([]);
});

test("no_doc_cites_the_unreleased_0_3_1", async () => {
  const files = ["README.md", "SECURITY.md", "CHANGELOG.md"];
  for await (const file of new Bun.Glob("docs/**/*.md").scan(root.pathname)) files.push(file);
  for (const dir of await packageDirs()) {
    if (dir !== ".") files.push(`${dir}/README.md`);
  }

  const stale: string[] = [];
  for (const file of files) {
    const markdown = await Bun.file(new URL(file, root)).text();
    for (const paragraph of markdown.split(/\n\s*\n/)) {
      if (file === "docs/compatibility.md" && paragraph.startsWith("**The 0.3.x promise.**")) continue;
      if (/\b(?:from|in)\s+`?v?0\.3\.1\b/i.test(paragraph)) stale.push(`${file}: ${paragraph}`);
    }
  }
  expect(stale).toEqual([]);
});

test("security_policy_and_release_checklist_name_every_package", async () => {
  const security = await Bun.file(new URL("SECURITY.md", root)).text();
  const compatibility = await Bun.file(new URL("docs/compatibility.md", root)).text();
  const release = compatibility.split("\n## Release process\n")[1]?.split("\n## ")[0] ?? "";
  for (const dir of await packageDirs()) {
    const { name } = await readManifest(dir);
    expect(security).toContain(`\`${name}\``);
    expect(release).toContain(`\`${name}\``);
  }
});

/** The register entries of a release that its changelog section names nowhere. */
async function absentFromChangelog(version: string, registers: readonly string[]): Promise<string[]> {
  const changelog = await Bun.file(new URL("CHANGELOG.md", root)).text();
  const section = changelog.split(`\n## ${version} `)[1]?.split("\n## ")[0] ?? "";
  expect(section).not.toBe("");
  const missing: string[] = [];
  for (const file of registers) {
    const entries: { name: string }[] = await Bun.file(new URL(`scripts/release/api/${file}`, root)).json();
    // A member reference such as `HostWiring.runOptions` names its declaration too.
    for (const { name } of entries)
      if (![`\`${name}\``, `\`${name}.`].some((form) => section.includes(form))) missing.push(`${file}: ${name}`);
  }
  return missing;
}

test("changelog_0_4_1_has_a_line_for_every_register_entry", async () => {
  expect(await absentFromChangelog("0.4.1", ["register-0.4.1.json", "register-0.4.1-starter.json"])).toEqual([]);
});

test("changelog_0_6_0_has_a_line_for_every_register_entry", async () => {
  const registers = ["", "-starter", "-runner-quickjs", "-a2ui"].map((name) => `register-0.6.0${name}.json`);
  expect(await absentFromChangelog("0.6.0", registers)).toEqual([]);
});

test("adopter_notes_0_5_name_every_request_item_of_plans_043_to_048", async () => {
  // The items the 0.5.0 scope decision gave plans 043–048, from its "Items" table.
  const scope = await Bun.file(new URL("decision-logs/2026-11-24-2209-release-0-5-0-scope.md", root)).text();
  const held = new Set<string>();
  for (const [, id, plan] of scope.matchAll(/^\| (LF-\d+)[^|]*\| \[?(\d{3})\]?[^|]*\|/gm))
    if (Number(plan) >= 43 && Number(plan) <= 48) held.add(id as string);
  expect(held.size).toBeGreaterThanOrEqual(20);
  expect(await absentFromAdopterNotes050(held)).toEqual([]);
});

/** The LF ids that are neither a row of `docs/adopters-0.5.md` nor named in the first cell of its "Not delivered" table. */
async function absentFromAdopterNotes050(held: Set<string>): Promise<string[]> {
  const notes = await Bun.file(new URL("docs/adopters-0.5.md", root)).text();
  const [shipped = "", notDelivered = ""] = notes.split("\n## Not delivered\n");
  // A row may qualify its id, as in `| LF-53 (case) |`.
  const rows = new Set([...shipped.matchAll(/^\| (LF-\d+)\b[^|]*\|/gm)].map((match) => match[1]));
  const declined = [...notDelivered.matchAll(/^\| ([^|]*)\|/gm)].map((match) => match[1] as string).join(" ");
  return [...held].filter((id) => !rows.has(id) && !new RegExp(`\\b${id}\\b`).test(declined));
}

test("adopter_notes_0_5_name_every_request_item_of_plans_050_to_055", async () => {
  // The items the scope-extension decision gave plans 050–055, from its "Rows" table (row, title, plan, disposition).
  const scope = await Bun.file(new URL("decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md", root)).text();
  const held = new Set<string>();
  for (const [, id, plan] of scope.matchAll(/^\| (LF-\d+) \|[^|]*\| (\d{3})\b[^|]*\|/gm))
    if (Number(plan) >= 50 && Number(plan) <= 55) held.add(id as string);
  expect(held.size).toBeGreaterThanOrEqual(20);
  expect(await absentFromAdopterNotes050(held)).toEqual([]);
});

/** Drops the text where a later release may be named: the adopter notes' "Not delivered" table and the checklist's request column. */
function shippedText(file: string, markdown: string): string {
  if (file === "docs/adopters-0.4.md" || file === "docs/adopters-0.5.md")
    return markdown.replace(/\n## Not delivered\n[\s\S]*?(?=\n## |$)/, "\n");
  if (file === "docs/security-checklist.md") return markdown.replace(/^(\|.*\|)[^|\n]*\|[ \t]*$/gm, "$1");
  return markdown;
}

/** A shipped page names a release after 0.6.0 as if it were out. Move it with each release. */
const laterRelease = /\b(?:from|in)\s+`?v?0\.(?:7|8)\.0\b/i;

test("later_release_check_matches_only_releases_after_0_6_0", () => {
  for (const text of ["Ships in 0.7.0.", "from `v0.8.0` on"]) expect(text).toMatch(laterRelease);
  for (const text of ["Ships in 0.6.0.", "from 0.5.0"]) expect(text).not.toMatch(laterRelease);
});

test("no_doc_presents_a_later_release_item_as_shipped", async () => {
  const files = ["README.md", "SECURITY.md", "CHANGELOG.md"];
  for await (const file of new Bun.Glob("docs/**/*.md").scan(root.pathname)) files.push(file);
  for (const dir of await packageDirs()) {
    if (dir !== ".") files.push(`${dir}/README.md`);
  }

  const stale: string[] = [];
  for (const file of files) {
    const markdown = shippedText(file, await Bun.file(new URL(file, root)).text());
    for (const paragraph of markdown.split(/\n\s*\n/)) {
      if (laterRelease.test(paragraph)) stale.push(`${file}: ${paragraph}`);
    }
  }
  expect(stale).toEqual([]);
});

test("later_release_check_ignores_only_the_not_delivered_table_and_request_column", () => {
  const notes = "## A\n\nShips in 0.5.0.\n\n## Not delivered\n\n| x | in 0.5.0 |\n";
  expect(shippedText("docs/adopters-0.4.md", notes)).toContain("Ships in 0.5.0.");
  expect(shippedText("docs/adopters-0.4.md", notes)).not.toContain("| x | in 0.5.0 |");
  const checklist = "| a | in 0.5.0 | c | [LF-1](x) in 0.5.0 |\n";
  expect(shippedText("docs/security-checklist.md", checklist)).toBe("| a | in 0.5.0 | c |\n");
});
