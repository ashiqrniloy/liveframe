import { compileValidator } from "../../index.ts";
import { ephemeralManifest } from "../../sdk/elements.ts";
import capabilities from "./proof/capabilities.json" with { type: "json" };
import catalog from "./proof/catalog.json" with { type: "json" };

/** The validator the streaming-loop test and bench draw against: the proof catalog, no actions. */
export const streamLoopValidator = compileValidator({
  catalog,
  capabilities,
  manifest: ephemeralManifest({ catalogId: catalog.catalogId, actions: [] }),
});

/** An element document of `rows + 3` nodes: a stack holding a heading text and a stack of `rows` text rows. */
export function streamLoopDocument(rows: number): unknown {
  return {
    kind: "stack",
    props: { label: "Session" },
    children: [
      { kind: "text", key: "title", props: { text: "Agent session" } },
      {
        kind: "stack",
        key: "rows",
        props: {},
        children: Array.from({ length: rows }, (_, i) => ({ kind: "text", key: `r${i}`, props: { text: `Row ${i}` } })),
      },
    ],
  };
}

/** The text cut into chunks of `size` characters, as a model's tokens arrive. */
export function chunksOf(text: string, size: number): string[] {
  return Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size));
}

/** The arguments the guide's streaming loop reads: everything else in it is the library's. */
export type GuideLoop = (
  validator: unknown,
  llm: AsyncIterable<string>,
  send: (message: { tree?: unknown; patch?: unknown }) => void,
  now: () => number,
  streamElements: unknown,
) => Promise<unknown>;

/** The loop of `docs/sdk.md` "Draw agent JSON while it streams", as written there, so a test and the bench run it. */
export async function guideStreamLoop(): Promise<GuideLoop> {
  const guide = await Bun.file(new URL("../../../docs/sdk.md", import.meta.url)).text();
  const section = guide.slice(guide.indexOf("## Draw agent JSON while it streams"));
  const block = section.match(/```ts\n([\s\S]*?)```/)?.[1];
  if (!block?.includes("FRAME_MS")) throw new Error("Streaming loop block missing from docs/sdk.md");
  const body = block.replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];\s*$/gm, "");
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(body);
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => GuideLoop;
  return new AsyncFunction("validator", "llm", "send", "now", "streamElements", js);
}
