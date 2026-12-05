// Plan 050 T5: `renderAll` batches through `Runner.renderMany` and falls back to one `render` per job (LF-32).
import { expect, test } from "bun:test";
import { type Result, type UiTree, validateCapabilities, validateCatalog } from "@arnilo/liveframe";
import { pack, type WidgetPackage } from "@arnilo/liveframe/pack";
import { type RenderJob, type Runner, renderAll, templateRunner } from "@arnilo/liveframe/preview";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(validateCapabilities({ format: "liveframe-capabilities/1", actions: {}, sources: {} }));
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const pkg: WidgetPackage = value(
  pack(
    {
      template: {
        format: "liveframe-template/1",
        root: { kind: "text", props: { text: { $path: "params.text" } } },
      },
      manifest: {
        format: "liveframe-manifest/1",
        id: "echo",
        version: "1.0.0",
        catalogId: "proof.ui@1",
        params: schema({ text: { type: "string", maxLength: 20 } }),
        state: schema({}),
        context: schema({}),
        initialState: {},
        sources: {},
        actions: [],
      },
      scenarios: [{ name: "default", params: { text: "a" }, context: {}, data: {} }],
    } as never,
    { catalog, capabilities },
  ),
);
const job = (text: string): RenderJob => ({
  pkg,
  inputs: { params: { text }, state: {}, context: {}, data: {}, actions: {} },
  options: { catalog, capabilities, surfaceId: "s", revision: 1 },
});
const jobs = ["a", "b", "c"].map(job);
const textOf = (result: Result<UiTree> | undefined) => (result?.ok ? result.value.root.props?.text : undefined);
const runnerFailed = { ok: false, errors: [{ kind: "render-failed", pointer: "", message: "Runner failed" }] } as const;

/** A template runner whose `renderMany` answers each job by itself, recording the batches. */
function batching(answer?: (results: Result<UiTree>[]) => unknown) {
  const inner = templateRunner();
  const batches: (readonly RenderJob[])[] = [];
  const runner: Runner = {
    render: (p, i, o) => inner.render(p, i, o),
    async renderMany(batch) {
      batches.push(batch);
      const results = await Promise.all(batch.map((j) => inner.render(j.pkg, j.inputs, j.options)));
      return (answer ? answer(results) : results) as Result<UiTree>[];
    },
  };
  return { runner, batches };
}

test("render_many_answers_in_job_order", async () => {
  const { runner, batches } = batching();
  const results = await renderAll(runner, jobs);
  expect(results.map(textOf)).toEqual(["a", "b", "c"]);
  expect(batches).toEqual([jobs]);
});

test("a_failing_job_does_not_fail_the_batch", async () => {
  const fail = { ok: false, errors: [{ kind: "render-failed", pointer: "", message: "boom" }] } as const;
  const { runner } = batching((results) => results.map((result, i) => (i === 1 ? fail : result)));
  const results = await renderAll(runner, jobs);
  expect(results.map(textOf)).toEqual(["a", undefined, "c"]);
  expect(results[1]).toEqual(fail);
  // A non-`Result` entry fails only its own job.
  const { runner: odd } = batching((results) => results.map((result, i) => (i === 2 ? "tree" : result)));
  const oddResults = await renderAll(odd, jobs);
  expect(oddResults.map(textOf)).toEqual(["a", "b", undefined]);
  expect(oddResults[2]).toEqual(runnerFailed);
});

test("an_empty_batch_returns_an_empty_list", async () => {
  const { runner, batches } = batching();
  expect(await renderAll(runner, [])).toEqual([]);
  expect(batches).toHaveLength(0);
});

test("render_all_falls_back_to_render", async () => {
  const inner = templateRunner();
  let renders = 0;
  const runner: Runner = {
    render(p, i, o) {
      renders++;
      if ((i.params as { text?: string }).text === "b") throw new Error("thrown");
      return inner.render(p, i, o);
    },
  };
  const results = await renderAll(runner, jobs);
  expect(renders).toBe(3);
  expect(results.map(textOf)).toEqual(["a", undefined, "c"]);
  expect(results[1]).toEqual(runnerFailed);
});

test("a_malformed_batch_answer_fails_every_job", async () => {
  for (const answer of [
    (results: unknown[]) => results.slice(1),
    (results: unknown[]) => [...results, results[0]],
    () => ({ 0: 1, length: 3 }),
    () => undefined,
    () => {
      throw new Error("thrown");
    },
  ]) {
    const { runner } = batching(answer);
    expect(await renderAll(runner, jobs)).toEqual(jobs.map(() => runnerFailed));
  }
});
