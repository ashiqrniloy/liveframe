/**
 * OpenAI Responses API (`POST /v1/responses`) over Bun's `fetch`. A schema becomes
 * `text.format: { type: "json_schema", name, strict: true, schema }`; the answer is the `output_text` parts of the
 * `message` items; usage is `usage.input_tokens` and `usage.output_tokens`. The key is read from `OPENAI_API_KEY` at
 * each call and never appears in a result or an error.
 */
import type { ModelAdapter } from "../run.ts";

type Output = { type: string; content?: { type: string; text?: string }[] };

export function openaiAdapter(model: string, { maxTokens = 8192 }: { maxTokens?: number } = {}): ModelAdapter {
  return {
    id: model,
    family: "openai",
    async complete(turns, { schema }) {
      const key = process.env.OPENAI_API_KEY;
      if (!key) throw new Error("OPENAI_API_KEY is not set");
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          max_output_tokens: maxTokens,
          input: turns,
          ...(schema === undefined
            ? {}
            : { text: { format: { type: "json_schema", name: "liveframe_answer", strict: true, schema } } }),
        }),
      });
      const body = (await response.json()) as {
        output?: Output[];
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { type?: string; code?: string };
      };
      if (!response.ok)
        throw new Error(`OpenAI answered ${response.status} ${body.error?.code ?? body.error?.type ?? ""}`.trim());
      const text = (body.output ?? [])
        .filter((item) => item.type === "message")
        .flatMap((item) => item.content ?? [])
        .flatMap((part) => (part.type === "output_text" ? [part.text ?? ""] : []))
        .join("");
      return { text, usage: { input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 } };
    },
  };
}
