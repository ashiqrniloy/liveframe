import { nodeAxisValues } from "../formats/axes.ts";
import {
  type CompileValidatorOptions,
  classifyCatalogChange,
  compileValidator,
  type LanguageSchema,
  type Result,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../index.ts";
import { type ConformanceCase, check } from "./case.ts";

function value<T>(result: Result<T>, rule: string, spec: string): T {
  check(result.ok, rule, spec, result.ok ? [] : result.errors);
  return result.value;
}

const urlLike = /^(?:href|src|url)$|(?:Href|Src|Url)$/;

/** Paths of string props named like URLs that nothing constrains: no `url` rule, `pattern` or `enum` (spec §5, security). */
function plainUrlProps(schema: LanguageSchema, path: string): string[] {
  if (schema.type === "array") return plainUrlProps(schema.items, `${path}[]`);
  const members = schema.type === "object" ? [schema] : schema.type === undefined ? Object.values(schema.mapping) : [];
  return members.flatMap((member) =>
    Object.entries(member.properties).flatMap(([name, prop]) =>
      prop.type === "string"
        ? urlLike.test(name) && !prop.url && prop.pattern === undefined && !prop.enum
          ? [`${path}.${name}`]
          : []
        : plainUrlProps(prop, `${path}.${name}`),
    ),
  );
}

/** A name outside `icons`: the case `icon_props_refuse_an_undeclared_name` writes it into an example. */
function undeclaredIcon(icons: readonly string[]): string {
  let name = "undeclared-icon";
  while (icons.includes(name)) name += "-x";
  return name;
}

type ExampleNode = { kind: string; props: Record<string, unknown>; children?: ExampleNode[] };

/** Validate app documents and examples, with optional compatibility against a published catalog. */
export function catalogSuite({
  catalog,
  capabilities,
  manifest,
  examples,
  published,
}: CompileValidatorOptions & {
  readonly examples: readonly unknown[];
  readonly published?: unknown;
}): ConformanceCase[] {
  function installed(rule: string) {
    const checked = {
      catalog: value(validateCatalog(catalog), rule, "§5"),
      capabilities: value(validateCapabilities(capabilities), rule, "§7.1"),
    };
    return { ...checked, manifest: value(validateManifest(manifest, checked), rule, "§7.1") };
  }
  const cases: ConformanceCase[] = [
    {
      name: "catalog_installs",
      async run() {
        value(validateCatalog(catalog), "catalog_installs", "§5");
      },
    },
    {
      name: "capabilities_install",
      async run() {
        value(validateCapabilities(capabilities), "capabilities_install", "§7.1");
      },
    },
    {
      name: "manifest_installs_against_the_catalog",
      async run() {
        installed("manifest_installs_against_the_catalog");
      },
    },
    {
      name: "url_props_declare_a_url_rule",
      async run() {
        const rule = "url_props_declare_a_url_rule";
        const checked = value(validateCatalog(catalog), rule, "§5");
        const plain = checked.definitions.flatMap((d) => plainUrlProps(d.props, d.kind));
        check(!plain.length, rule, "§5", [
          `${plain.length} URL-named string props accept any string; declare url: { schemes: [...] }, a pattern or an enum`,
          ...plain,
        ]);
      },
    },
    {
      name: "every_kind_and_variant_has_a_valid_example",
      async run() {
        const rule = "every_kind_and_variant_has_a_valid_example";
        const options = installed(rule);
        const validator = compileValidator(options);
        const definitions = new Map(options.catalog.definitions.map((d) => [d.kind, d]));
        const covered = new Set<string>();
        for (const example of examples) {
          const tree = value(validator.validateTree(example), rule, "§10");
          const pending = [tree.root];
          for (const node of pending) {
            const definition = definitions.get(node.kind);
            covered.add(`${node.kind}.${node.variant ?? definition?.defaultVariant}`);
            // One example per axis value (one axis at a time), not the product.
            if (definition?.axes)
              for (const [i, axis] of Object.keys(definition.axes).entries())
                covered.add(`${node.kind}.${axis}:${nodeAxisValues(definition, node.props)[i]}`);
            pending.push(...(node.children ?? []));
          }
        }
        const missing = options.catalog.definitions.flatMap((d) => [
          ...d.variants
            .filter((variant) => !covered.has(`${d.kind}.${variant}`))
            .map((variant) => `${d.kind}.${variant}`),
          ...Object.keys(d.axes ?? {}).flatMap((axis) => {
            const schema = d.props.properties[axis];
            const values = schema?.type === "string" ? (schema.enum ?? []) : [];
            return values
              .filter((value) => !covered.has(`${d.kind}.${axis}:${value}`))
              .map((value) => `${d.kind}.${axis}:${value}`);
          }),
        ]);
        check(!missing.length, rule, "§13", [`Missing ${missing.length} kind/variant examples`, ...missing]);
      },
    },
    {
      name: "icon_props_refuse_an_undeclared_name",
      async run() {
        const rule = "icon_props_refuse_an_undeclared_name";
        const options = installed(rule);
        const iconProps = new Map(
          options.catalog.definitions.map((d) => [
            d.kind,
            Object.entries(d.props.properties)
              .filter(([, schema]) => schema.type === "string" && schema.icon)
              .map(([name]) => name),
          ]),
        );
        if (![...iconProps.values()].some((names) => names.length)) return;
        const validator = compileValidator(options);
        const name = undeclaredIcon(options.catalog.vocabulary.icons ?? []);
        let probed = 0;
        for (const example of examples) {
          const tree = JSON.parse(JSON.stringify(value(validator.validateTree(example), rule, "§10"))) as {
            root: ExampleNode;
          };
          const pending: [ExampleNode, string][] = [[tree.root, "/root"]];
          for (const [node, pointer] of pending) {
            for (const prop of iconProps.get(node.kind) ?? []) {
              if (!Object.hasOwn(node.props, prop)) continue;
              const kept = node.props[prop];
              node.props[prop] = name;
              const result = validator.validateTree(tree);
              const at = `${pointer}/props/${prop}`;
              check(
                !result.ok && result.errors.some((e) => e.kind === "invalid-prop" && e.pointer === at),
                rule,
                "§10",
                [`${node.kind}.${prop} accepted the undeclared icon name ${name} at ${at}`],
              );
              node.props[prop] = kept;
              probed++;
            }
            for (const [i, child] of (node.children ?? []).entries()) pending.push([child, `${pointer}/children/${i}`]);
          }
        }
        check(probed > 0, rule, "§13", ["No example sets an icon prop; add one so the declared set is exercised"]);
      },
    },
  ];
  if (published !== undefined)
    cases.push({
      name: "breaking_changes_take_a_new_major_catalog_id",
      async run() {
        const rule = "breaking_changes_take_a_new_major_catalog_id";
        const before = value(validateCatalog(published), rule, "§5");
        const after = value(validateCatalog(catalog), rule, "§5");
        const change = classifyCatalogChange(before, after);
        const previous = before.catalogId.lastIndexOf("@");
        const next = after.catalogId.lastIndexOf("@");
        const compatible =
          change.level === "major"
            ? before.catalogId.slice(0, previous) === after.catalogId.slice(0, next) &&
              BigInt(after.catalogId.slice(next + 1)) > BigInt(before.catalogId.slice(previous + 1))
            : before.catalogId === after.catalogId;
        check(compatible, rule, "§5", [
          change.level === "major"
            ? "A breaking change must keep the catalog name and increase its major version"
            : "A compatible change must keep catalogId unchanged",
          ...change.reasons,
        ]);
      },
    });
  return cases;
}
