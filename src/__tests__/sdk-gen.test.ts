import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  generateDefinitions as generateDefinitionsFromSubpath,
  generateDigest as generateDigestFromSubpath,
  generate as generateFromSubpath,
} from "@arnilo/liveframe/sdk/gen";
import { validateCatalog } from "../formats/catalog.ts";
import { arr, bool, obj, str } from "../schema.ts";
import { generate, generateDefinitions } from "../sdk/gen.ts";
import proof from "./fixtures/proof/catalog.json" with { type: "json" };

const catalog = validateCatalog(proof);
if (!catalog.ok) throw new Error(JSON.stringify(catalog.errors));
const fixture = "src/__tests__/fixtures/widgets/ui.gen.ts";
const definitionsFixture = "src/__tests__/fixtures/widgets/ui.definitions.gen.ts";
const carriesInput = "src/__tests__/fixtures/widgets/carries.json";
const carriesFixture = "src/__tests__/fixtures/widgets/carries.definitions.gen.ts";
const cli = "src/cli/liveframe.ts";
const input = "src/__tests__/fixtures/proof/catalog.json";

test("gen_prints_nullable", () => {
  const definition = catalog.value.definitions[0];
  if (!definition) throw new Error("Missing definition");
  const output = generate({
    ...catalog.value,
    definitions: [
      {
        ...definition,
        props: obj({
          label: str({ maxLength: 2, enum: ["ok"], nullable: true }),
          flags: arr(bool({ nullable: true }), { maxItems: 2, nullable: true }),
          nested: obj({ flag: bool({ nullable: true }) }, {}, { nullable: true }),
        }),
      },
    ],
  });
  expect(output).toContain('readonly label: "ok" | null;');
  expect(output).toContain("readonly flags: ReadonlyArray<boolean | null> | null;");
  expect(output).toContain("readonly flag: boolean | null;");
  expect(output).toContain("} | null;");
});

// A catalog whose events carry nothing names no intent type; importing one fails an adopter's `noUnusedImports`.
test("gen_imports_only_the_intent_types_it_uses", () => {
  const silent = {
    ...catalog.value,
    definitions: catalog.value.definitions.map((d) => ({
      ...d,
      events: Object.fromEntries(Object.entries(d.events).map(([k, e]) => [k, { ...e, carries: "none" as const }])),
    })),
  };
  const output = generate(silent);
  expect(output).not.toContain("_Intent,");
  expect(output).not.toContain("_LocalIntent,");
  expect(output).toContain("type Element as _Element,");
  expect(generate(catalog.value)).toContain("type Intent as _Intent,");
  expect(generate(catalog.value)).toContain("type LocalIntent as _LocalIntent,");
});

test("gen_accepts_minimums_without_changing_value_types", () => {
  const definition = catalog.value.definitions[0];
  if (!definition) throw new Error("Missing definition");
  const { structure: _, ...document } = catalog.value;
  const withProps = (props: typeof definition.props) => ({ ...document, definitions: [{ ...definition, props }] });
  const bounded = withProps(
    obj({ label: str({ minLength: 1, maxLength: 80 }), flags: arr(bool(), { minItems: 1, maxItems: 4 }) }),
  );
  expect(validateCatalog(bounded).ok).toBe(true);
  expect(generate(bounded)).toBe(
    generate(withProps(obj({ label: str({ maxLength: 80 }), flags: arr(bool(), { maxItems: 4 }) }))),
  );
});

async function run(args: string[]) {
  const child = Bun.spawn([process.execPath, "--conditions", "liveframe:source", cli, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => child.kill(), 10_000);
  try {
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    return { code, stderr };
  } finally {
    clearTimeout(timer);
  }
}

test("sdk_gen_subpath_matches_cli_output", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-sdk-gen-"));
  try {
    for (const implementations of [false, true]) {
      const out = join(dir, implementations ? "ui.definitions.gen.ts" : "ui.gen.ts");
      const args = ["gen", input, "--out", out, ...(implementations ? ["--implementations"] : [])];
      expect((await run(args)).code).toBe(0);
      const emitted = implementations
        ? generateDefinitionsFromSubpath(catalog.value)
        : generateFromSubpath(catalog.value);
      expect(emitted).toBe(await Bun.file(out).text());
    }
    const indexOut = join(dir, "catalog.index.md");
    expect((await run(["gen", input, "--digest", "--index", "--out", indexOut])).code).toBe(0);
    expect(generateDigestFromSubpath(catalog.value, { index: true })).toBe(await Bun.file(indexOut).text());
    const kindsOut = join(dir, "catalog.kinds.md");
    expect((await run(["gen", input, "--digest", "--kinds", "button,textField", "--out", kindsOut])).code).toBe(0);
    expect(generateDigestFromSubpath(catalog.value, { kinds: ["button", "textField"] })).toBe(
      await Bun.file(kindsOut).text(),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("gen_is_deterministic_and_formatted", async () => {
  const output = generate(catalog.value);
  expect(generate(catalog.value)).toBe(output);
  expect(output).toBe(await Bun.file(fixture).text());
  const child = Bun.spawn([process.execPath, "x", "--no-install", "biome", "format", fixture], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => child.kill(), 10_000);
  try {
    expect(await child.exited).toBe(0);
  } finally {
    clearTimeout(timer);
  }
});

test("gen_check_detects_drift", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-gen-"));
  const out = join(dir, "ui.gen.ts");
  try {
    expect((await run(["gen", input, "--out", out])).code).toBe(0);
    expect(await Bun.file(out).text()).toBe(generate(catalog.value));
    expect((await run(["gen", input, "--out", out, "--check"])).code).toBe(0);
    const edited = `${await Bun.file(out).text()}// drift\n`;
    await Bun.write(out, edited);
    const drift = await run(["gen", input, "--out", out, "--check"]);
    expect(drift.code).toBe(1);
    expect(drift.stderr).toContain("line");
    expect(await Bun.file(out).text()).toBe(edited);
    const missing = join(dir, "missing.ts");
    expect((await run(["gen", input, "--out", missing, "--check"])).code).toBe(1);
    expect(await Bun.file(missing).exists()).toBe(false);
    expect((await run(["gen", input, "--out", fixture, "--check"])).code).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("gen_rejects_malformed_catalog", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-gen-"));
  try {
    const bad = join(dir, "bad.json");
    const out = join(dir, "ui.ts");
    await Bun.write(bad, JSON.stringify({ ...proof, catalogId: 1 }));
    const result = await run(["gen", bad, "--out", out]);
    expect(result.code).toBe(2);
    expect(JSON.parse(result.stderr)).toContainEqual(expect.objectContaining({ pointer: "/catalogId" }));
    expect(await Bun.file(out).exists()).toBe(false);
    await Bun.write(bad, "{");
    expect((await run(["gen", bad, "--out", out])).code).toBe(2);
    expect((await run(["gen", input])).code).toBe(2);
    expect((await run(["gen", input, "--out", out, "--unknown"])).code).toBe(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("gen_escapes_docs_and_property_names_and_rejects_collisions", () => {
  const definition = catalog.value.definitions[0];
  if (!definition) throw new Error("fixture");
  const custom = {
    ...definition,
    kind: "custom-kind",
    description: "Close */ safely\nwith documentation",
    props: {
      type: "object" as const,
      properties: {
        "odd-name": { type: "array" as const, maxItems: 3, items: { type: "number" as const } },
        nested: { type: "object" as const, properties: {}, required: [], additionalProperties: false as const },
        choice: { type: "string" as const, maxLength: 200, enum: ['quotes " and | pipes '.repeat(6), "short"] },
      },
      required: ["odd-name"],
      additionalProperties: false as const,
    },
  };
  const output = generate({ ...catalog.value, definitions: [custom] });
  expect(output).toContain("export const CustomKind");
  expect(output).toContain('readonly "odd-name": ReadonlyArray<number>');
  expect(output).toContain("Close * / safely");
  expect(output).toContain(JSON.stringify(custom.props.properties.choice.enum[0]));
  expect(() => new Bun.Transpiler({ loader: "ts" }).transformSync(output)).not.toThrow();
  expect(() =>
    generate({
      ...catalog.value,
      definitions: [
        { ...custom, props: { ...custom.props, properties: { variant: { type: "boolean" } }, required: [] } },
      ],
    }),
  ).toThrow(/collision/i);
  expect(() => generate({ ...catalog.value, definitions: [custom, { ...custom, kind: "customKind" }] })).toThrow(
    /collision/i,
  );
});

test("gen_emits_carry_literals", async () => {
  const carried = validateCatalog(await Bun.file(carriesInput).json());
  if (!carried.ok) throw new Error(JSON.stringify(carried.errors));
  const output = generateDefinitions(carried.value);
  expect(output).toContain('carries: "number",');
  expect(output).toContain('carries: "integer",');
  expect(output).toContain("carries: {\n        object: {");
  expect(output).toContain("} as const satisfies Definition;");
});

test("gen_with_manifest_types_action_and_state_local_writes", async () => {
  const manifest = await Bun.file("conformance/corpus/common/local-manifest.json").json();
  const output = generate(catalog.value, { manifest });
  expect(output).toContain("export const action:");
  expect(output).toContain("export const state:");
  expect(output).toContain('readonly key: "q"');
  expect(output).toContain('readonly key: "expanded"');
  expect(output).toContain("readonly fromLocal?: keyof _Local & string");
  expect(output).toContain("readonly fromLocal?: Readonly<Record<string, keyof _Local & string>>");
});

test("gen_implementations_literal_and_drift_checked", async () => {
  const output = generateDefinitions(catalog.value);
  expect(generateDefinitions(catalog.value)).toBe(output);
  expect(output).toBe(await Bun.file(definitionsFixture).text());
  expect(output.startsWith("// Generated by liveframe gen. Do not edit.")).toBe(true);
  expect(output).toContain("export const Button = {");
  expect(output).not.toContain("primitive<");
  const child = Bun.spawn(
    [process.execPath, "x", "--no-install", "biome", "format", definitionsFixture, carriesFixture],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const timer = setTimeout(() => child.kill(), 10_000);
  try {
    expect(await child.exited).toBe(0);
  } finally {
    clearTimeout(timer);
  }
  const dir = await mkdtemp(join(tmpdir(), "liveframe-gen-"));
  try {
    const out = join(dir, "ui.definitions.gen.ts");
    expect((await run(["gen", input, "--out", out, "--implementations"])).code).toBe(0);
    expect(await Bun.file(out).text()).toBe(output);
    expect((await run(["gen", input, "--out", out, "--implementations", "--check"])).code).toBe(0);
    expect((await run(["gen", input, "--out", out, "--check"])).code).toBe(1);
    await Bun.write(out, `${output}// drift\n`);
    const drift = await run(["gen", input, "--out", out, "--implementations", "--check"]);
    expect(drift.code).toBe(1);
    expect(drift.stderr).toContain("line");
    expect((await run(["gen", carriesInput, "--out", carriesFixture, "--implementations", "--check"])).code).toBe(0);
    expect((await run(["gen", input, "--out", definitionsFixture, "--implementations", "--check"])).code).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Task 11 finding F7: without a known command the CLI names every command, not only `gen`. */
test("cli_without_a_known_command_lists_every_command", async () => {
  for (const args of [[], ["bogus"], ["preview"], ["--help"]]) {
    const { code, stderr } = await run(args);
    expect(code).toBe(2);
    const usage = JSON.parse(stderr)[0].message as string;
    for (const command of ["gen", "check", "check-packages", "migrate", "preview capture", "mcp"])
      expect(usage).toContain(`Usage: liveframe ${command} `);
  }
  // A known command keeps its own usage.
  const gen = await run(["gen"]);
  expect(gen.code).toBe(2);
  expect(gen.stderr).toContain("Usage: liveframe gen ");
  expect(gen.stderr).not.toContain("Usage: liveframe check ");
});
