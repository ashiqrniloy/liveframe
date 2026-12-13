import type { Result } from "../errors.ts";
import type { Capabilities } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { UiTree } from "../formats/tree.ts";
import type { WidgetInputs } from "../sdk/types.ts";
import type { TemplateLimits } from "../template/render.ts";

export type RunnerOptions = {
  readonly catalog: Catalog;
  readonly capabilities: Capabilities;
  /** The deployment's URL hosts (`compileValidator({ urlHosts })`); the runner's own check uses the same list. */
  readonly urlHosts?: readonly string[];
  readonly surfaceId: string;
  readonly revision: number;
  /** `steps` bounds a template widget's evaluation (spec §7.6); a code widget ignores it. */
  readonly limits?: TemplateLimits;
  readonly timeoutMs?: number;
  /** Include bounded, untrusted widget exception text in errors. Defaults to false. */
  readonly debug?: boolean;
  /**
   * The library packages a package's `manifest.dependencies` pin, code or template (spec §7.5), as
   * `loadPlacement` returns them. Each is matched by `(id, version)` and must have the pinned hash
   * (`not-found`, `hash-mismatch`); nothing is fetched. Ignored by a package with no dependencies.
   */
  readonly libraries?: readonly WidgetPackage[];
};

/** One render of a batch: `Runner.render`'s three arguments. */
export type RenderJob = {
  readonly pkg: WidgetPackage;
  readonly inputs: WidgetInputs;
  readonly options: RunnerOptions;
};

/** Backend execution supplied by the app, shared by preview and production. */
export interface Runner {
  render(pkg: WidgetPackage, inputs: WidgetInputs, options: RunnerOptions): Promise<Result<UiTree>>;
  /**
   * Optional: render a batch in one call (spec §7.5). Answers one result per job, in job order, and a job that
   * fails, is stopped or is killed changes no other job's result. The host still validates every tree itself.
   */
  renderMany?(jobs: readonly RenderJob[]): Promise<readonly Result<UiTree>[]>;
}

const runnerFailed: Result<never> = {
  ok: false,
  errors: [{ kind: "render-failed", pointer: "", message: "Runner failed" }],
};

/** A `Result`, or `render-failed` with a fixed message for anything a runner answered that is not one. */
function asResult(value: unknown): Result<UiTree> {
  return value !== null && typeof value === "object" && typeof (value as Result<unknown>).ok === "boolean"
    ? (value as Result<UiTree>)
    : runnerFailed;
}

/**
 * Render every job: through one `renderMany` call when the runner has it, otherwise one `render` per job. Resolves
 * one result per job, in order. A runner that throws, or answers a batch with anything but one entry per job, fails
 * every job of that batch with `render-failed`; a single job that throws or answers a non-`Result` fails alone.
 */
export async function renderAll(runner: Runner, jobs: readonly RenderJob[]): Promise<Result<UiTree>[]> {
  if (jobs.length === 0) return [];
  if (typeof runner.renderMany !== "function")
    return Promise.all(
      jobs.map(({ pkg, inputs, options }) =>
        Promise.resolve()
          .then(() => runner.render(pkg, inputs, options))
          .then(asResult, () => runnerFailed),
      ),
    );
  let answers: unknown;
  try {
    answers = await runner.renderMany(jobs);
  } catch {
    answers = undefined;
  }
  if (!Array.isArray(answers) || answers.length !== jobs.length) return jobs.map(() => runnerFailed);
  return answers.map(asResult);
}
