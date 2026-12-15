import type { Result } from "../errors.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { ActionStatus, Intent, IntentOrigin, Json, UiTree } from "../formats/tree.ts";
import type { pack } from "../pack/pack.ts";
import type { RenderLimits } from "../sdk/render.ts";
import type { CaptureBackend } from "./capture/index.ts";
import type { Runner } from "./runner.ts";

export type PackageRef = { readonly id: string; readonly version: string; readonly hash: string };
export type LoadedPackage = {
  readonly package: unknown;
  readonly files?: Readonly<Record<string, string>>;
  readonly entry?: string;
};
export type AuthoringHooks = {
  /** Return only packages and sources this agent is allowed to read. */
  readonly loadPackage?: (ref: PackageRef) => Promise<LoadedPackage | undefined>;
  /** Resolve a declared source with the host's viewer authorization and redaction policy. */
  readonly resolvePreviewSource?: (call: { readonly source: string; readonly params: Json }) => Promise<unknown>;
  /** Hand a verified packed draft to the app's own proposal flow; returns an opaque proposal id. */
  readonly proposeInstall?: (pkg: WidgetPackage) => Promise<{ readonly proposalId: string }>;
  /** Hand a placement input to the app's own proposal flow; returns an opaque proposal id. */
  readonly proposePlacement?: (input: {
    readonly package: PackageRef;
    readonly slot: string;
    readonly params: Json;
  }) => Promise<{ readonly proposalId: string }>;
};

/** One backend draft session (spec §7.5). */
export type PreviewSession = {
  /** Pack a draft; on success it becomes the session's current package. */
  update(draft: Parameters<typeof pack>[0]): Result<WidgetPackage>;
  /** Verify an installed package before replacing the current draft. */
  adopt(pkg: WidgetPackage): Result<WidgetPackage>;
  /** Render one scenario. Opt in to retain same-scenario state/context/actions unless overridden. */
  render(options: {
    scenario: string;
    state?: Json;
    context?: Json;
    actions?: Readonly<Record<string, ActionStatus>>;
    preserveState?: boolean;
    live?: boolean;
  }): Promise<Result<UiTree>>;
  /** Apply `setState` or a declared action to the current render. */
  intent(intent: Intent, origin?: IntentOrigin): Promise<Result<UiTree>>;
  /** Every intent applied since the current package was packed. */
  intents(): readonly Intent[];
  /** Render and check every scenario of the current package. */
  check(options?: { live?: boolean }): Promise<Result<readonly { scenario: string; result: Result<UiTree> }[]>>;
};

/** What authoring hands a host's `preview()` factory to bind its own `<Preview>` page. */
export type PreviewBinding = {
  readonly session: PreviewSession;
  /** The draft last packed successfully, for the page's manifest and scenario names. */
  package(): WidgetPackage;
};

/** The module `liveframe mcp <config-module>` default-exports (spec §13). */
export type AuthoringConfig = AuthoringHooks & {
  /** A catalog document, validated on start. */
  readonly catalog: unknown;
  /** A capabilities document, validated on start. */
  readonly capabilities: unknown;
  /** CLI only: allow draft directories beneath this existing root, resolved from the server working directory. */
  readonly draftRoot?: string;
  /** The app's runner. Without one, `liveframe mcp` exits 2 unless `trustDrafts` is `true`. */
  readonly runner?: Runner;
  /**
   * CLI only: `true` runs drafts in `workerRunner()` with the server's permissions when `runner` is omitted. Only
   * exactly `true` counts; give an agent you do not trust an isolated runner instead.
   */
  readonly trustDrafts?: boolean;
  /** Tree limits applied by both the runner and host validation. */
  readonly limits?: RenderLimits;
  /** Capture engine; the CLI lazily defaults to Playwright when omitted. */
  readonly capture?: CaptureBackend;
  /**
   * Hosts a captured preview page may reach besides its own origin. Default `[]`: every other request is
   * blocked. Invalid values exit 2 at /captureAllowHosts.
   */
  readonly captureAllowHosts?: readonly string[];
  /**
   * The deployment's URL hosts: every draft is checked as `compileValidator({ urlHosts })` checks it, so a draft
   * the production host would refuse fails here too. Invalid values exit 2 at /urlHosts.
   */
  readonly urlHosts?: readonly string[];
  /** Per-call capture cell bound: integer 1–48, default 12. Invalid values exit 2 at /maxCaptureCells. */
  readonly maxCaptureCells?: number;
  /** Show host `meta` (capability and manifest) to the agent. Default false: `meta` is the host's, not the agent's. */
  readonly exposeMeta?: boolean;
  /** Binds the app's preview page to the server's session; called once, after the first successful pack. */
  /**
   * Library packages the operator supplies to drafts importing `liveframe:lib/<id>@<version>`. Never the agent's:
   * no tool adds one. Each is validated on start and hash-checked when a draft packs or renders.
   */
  readonly libraries?: readonly WidgetPackage[];
  readonly preview?: (binding: PreviewBinding) => Promise<{ readonly url: string; close(): Promise<void> }>;
};
