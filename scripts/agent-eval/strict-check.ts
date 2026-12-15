/**
 * Verify that strict structured-output schemas emitted by `generateElementsSchema(..., { strict: true })`
 * and `generateTemplateSchema(..., { strict: true })` are accepted by a live provider (OpenAI Responses API
 * or Anthropic Messages API) and that the returned JSON normalizes and validates through Liveframe.
 *
 * Usage:
 *   OPENAI_API_KEY=... bun --conditions liveframe:source scripts/agent-eval/strict-check.ts
 *   OPENAI_API_KEY=... bun --conditions liveframe:source scripts/agent-eval/strict-check.ts --model gpt-4.1-mini --catalog starter
 *   ANTHROPIC_API_KEY=... bun --conditions liveframe:source scripts/agent-eval/strict-check.ts --provider anthropic --model claude-sonnet-4-5
 *   bun --conditions liveframe:source scripts/agent-eval/strict-check.ts --dry-run
 *
 * API keys are read from the environment and are never printed or written to any report.
 */
import starterCatalogJson from "../../packages/starter/src/catalog.json" with { type: "json" };
import proofCatalogJson from "../../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import proofCapabilitiesJson from "../../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import {
  type Capabilities,
  compileValidator,
  type Manifest,
  obj,
  str,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../../src/index.ts";
import { generateElementsSchema, generateTemplateSchema } from "../../src/sdk/gen.ts";
import {
  ephemeralManifest,
  normalizeStrictElements,
  normalizeStrictTemplate,
  renderElements,
} from "../../src/sdk/index.ts";
import { validateTemplate } from "../../src/template/index.ts";

type Provider = "openai" | "anthropic";

function parseArgs(argv: readonly string[]) {
  let provider: Provider = "anthropic";
  let model: string | undefined;
  let catalogName: "proof" | "starter" = "proof";
  let elementsDepth = 2;
  let templateDepth = 3;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--provider") provider = (argv[++i] as Provider) ?? "anthropic";
    else if (arg === "--model") model = argv[++i];
    else if (arg === "--catalog") catalogName = (argv[++i] as "proof" | "starter") ?? "proof";
    else if (arg === "--elements-depth") elementsDepth = Number(argv[++i]);
    else if (arg === "--template-depth") templateDepth = Number(argv[++i]);
    else if (arg === "--dry-run") dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  const resolvedModel =
    model ??
    (provider === "openai"
      ? (process.env.OPENAI_MODEL ?? "gpt-4.1-mini")
      : (process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5"));
  return { provider, model: resolvedModel, catalogName, elementsDepth, templateDepth, dryRun };
}

type ProviderResult = {
  readonly status: number;
  readonly ok: boolean;
  readonly text?: string;
  readonly error?: string;
  readonly requestId?: string | null;
};

async function callOpenAI(
  model: string,
  name: string,
  schema: Record<string, unknown>,
  prompt: string,
): Promise<ProviderResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set in the environment");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "system",
          content:
            "Return only JSON conforming to the provided strict Liveframe schema. Keep the surface minimal and valid.",
        },
        { role: "user", content: prompt },
      ],
      text: {
        format: {
          type: "json_schema",
          name,
          strict: true,
          schema,
        },
      },
    }),
  });
  const requestId = response.headers.get("x-request-id");
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    return {
      status: response.status,
      ok: false,
      requestId,
      error: JSON.stringify(body.error ?? body).slice(0, 600),
    };
  }
  const output = Array.isArray(body.output) ? body.output : [];
  const parts: string[] = [];
  for (const item of output) {
    if (item && typeof item === "object" && (item as { type?: string }).type === "message") {
      const content = (item as { content?: unknown[] }).content ?? [];
      for (const block of content) {
        if (block && typeof block === "object" && (block as { type?: string }).type === "output_text") {
          parts.push(String((block as { text?: string }).text ?? ""));
        }
      }
    }
  }
  return { status: response.status, ok: true, requestId, text: parts.join("") };
}

async function callAnthropic(
  model: string,
  _name: string,
  schema: Record<string, unknown>,
  prompt: string,
): Promise<ProviderResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set in the environment");
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
      output_config: {
        format: {
          type: "json_schema",
          schema,
        },
      },
    }),
  });
  const requestId = response.headers.get("request-id");
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    return {
      status: response.status,
      ok: false,
      requestId,
      error: JSON.stringify(body.error ?? body).slice(0, 600),
    };
  }
  const content = Array.isArray(body.content) ? body.content : [];
  const text = content
    .filter((b): b is { type: string; text: string } => Boolean(b && typeof b === "object" && "text" in b))
    .map((b) => b.text)
    .join("");
  return { status: response.status, ok: true, requestId, text };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rawCatalog = args.catalogName === "starter" ? starterCatalogJson : proofCatalogJson;
  const catalogChecked = validateCatalog(rawCatalog);
  if (!catalogChecked.ok) throw new Error(`Invalid catalog: ${JSON.stringify(catalogChecked.errors)}`);
  const catalog = catalogChecked.value;

  const capsChecked =
    args.catalogName === "proof"
      ? validateCapabilities(proofCapabilitiesJson)
      : validateCapabilities({ format: "liveframe-capabilities/1", sources: {}, actions: {} });
  if (!capsChecked.ok) throw new Error(`Invalid capabilities: ${JSON.stringify(capsChecked.errors)}`);
  const capabilities: Capabilities = capsChecked.value;

  const sampleManifestChecked = validateManifest(
    {
      format: "liveframe-manifest/1",
      id: "eval.strict",
      version: "1.0.0",
      catalogId: catalog.catalogId,
      params: obj({}),
      state: obj({ status: str({ maxLength: 32 }) }),
      initialState: { status: "ready" },
      context: obj({}),
      sources: {},
      actions: [],
    },
    { catalog, capabilities },
  );
  if (!sampleManifestChecked.ok) throw new Error(`Invalid manifest: ${JSON.stringify(sampleManifestChecked.errors)}`);
  const manifest: Manifest = sampleManifestChecked.value;

  const elementsSchemaText = generateElementsSchema(catalog, { strict: true, depth: args.elementsDepth });
  const templateSchemaText = generateTemplateSchema(catalog, {
    capabilities,
    manifest,
    strict: true,
    depth: args.templateDepth,
  });
  const elementsSchema = JSON.parse(elementsSchemaText) as Record<string, unknown>;
  const templateSchema = JSON.parse(templateSchemaText) as Record<string, unknown>;

  const summary: Record<string, unknown> = {
    date: new Date().toISOString().slice(0, 10),
    provider: args.provider,
    model: args.model,
    catalog: catalog.catalogId,
    elementsDepth: args.elementsDepth,
    templateDepth: args.templateDepth,
    elementsSchemaBytes: elementsSchemaText.length,
    templateSchemaBytes: templateSchemaText.length,
  };

  if (args.dryRun) {
    console.log(JSON.stringify({ ...summary, dryRun: true }, null, 2));
    return;
  }

  const call = args.provider === "openai" ? callOpenAI : callAnthropic;

  const elementsPrompt =
    'Build a minimal Liveframe element JSON surface in the flat nodes table: one root "stack" node (id "root", parent "", variant "", props [], style [], events [], attrs []) containing one child "text" node (id "t1", parent "root", variant "", props [{"key":"text","value":"Hello strict mode"}], style [], events [], attrs []).';
  const templatePrompt =
    'Build a minimal Liveframe template ("format": "liveframe-template/1", "components": []) in the flat nodes table: one root "stack" node (id "root", parent "", variant "", props [], style [], events [], directives []) containing one child "text" node (id "t1", parent "root", variant "", props [{"key":"text","value":{"$op":"$path","args":["state.status"]}}], style [], events [], directives []).';

  const elementsRes = await call(args.model, "liveframe_elements_strict", elementsSchema, elementsPrompt);
  const templateRes = await call(args.model, "liveframe_template_strict", templateSchema, templatePrompt);

  let elementsValidated = false;
  let elementsErrors: unknown;
  if (elementsRes.ok && elementsRes.text) {
    const parsed = JSON.parse(elementsRes.text) as unknown;
    const normalized = normalizeStrictElements(parsed, catalog);
    const eManifest = ephemeralManifest({ catalogId: catalog.catalogId, actions: [] });
    const validator = compileValidator({ catalog, capabilities, manifest: eManifest });
    const rendered = renderElements(normalized, { validator, surfaceId: "strict-check", revision: 1 });
    elementsValidated = rendered.ok;
    if (!rendered.ok) elementsErrors = rendered.errors;
  }

  let templateValidated = false;
  let templateErrors: unknown;
  if (templateRes.ok && templateRes.text) {
    const parsed = JSON.parse(templateRes.text) as unknown;
    const normalized = normalizeStrictTemplate(parsed, catalog);
    const checked = validateTemplate(normalized, { catalog, capabilities, manifest });
    templateValidated = checked.ok;
    if (!checked.ok) templateErrors = checked.errors;
  }

  const report = {
    ...summary,
    elements: {
      status: elementsRes.status,
      accepted: elementsRes.ok,
      requestId: elementsRes.requestId,
      validated: elementsValidated,
      ...(elementsRes.error ? { error: elementsRes.error } : {}),
      ...(elementsErrors ? { validationErrors: elementsErrors } : {}),
    },
    template: {
      status: templateRes.status,
      accepted: templateRes.ok,
      requestId: templateRes.requestId,
      validated: templateValidated,
      ...(templateRes.error ? { error: templateRes.error } : {}),
      ...(templateErrors ? { validationErrors: templateErrors } : {}),
    },
  };
  console.log(JSON.stringify(report, null, 2));
  if (!elementsRes.ok || !templateRes.ok) process.exitCode = 1;
}

await main();
