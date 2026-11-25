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
   * The library packages a code package's `manifest.dependencies` pin (spec §7.5), as
   * `loadPlacement` returns them. Each is matched by `(id, version)` and must have the pinned hash
   * (`not-found`, `hash-mismatch`); nothing is fetched. Ignored by a package with no dependencies.
   */
  readonly libraries?: readonly WidgetPackage[];
};

/** Backend execution supplied by the app, shared by preview and production. */
export interface Runner {
  render(pkg: WidgetPackage, inputs: WidgetInputs, options: RunnerOptions): Promise<Result<UiTree>>;
}
