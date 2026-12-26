/** The limits one render runs under inside the sandbox. */
export type Limits = {
  readonly memoryBytes: number;
  readonly stackBytes: number;
  /** The soft deadline: QuickJS's interrupt handler stops the render this long after it starts. */
  readonly timeoutMs: number;
};

/** What the host asks the child to render. `libraries` maps `liveframe:lib/<id>@<version>` to linked code. */
export type RenderRequest = {
  readonly type: "render";
  readonly id: number;
  readonly code: string;
  readonly libraries: Readonly<Record<string, string>>;
  /**
   * The key the child keeps this render's configuration under. Set when the host keeps the configuration's
   * text, which it does only for a deeply frozen catalog and capabilities pair.
   */
  readonly configKey?: number;
  /**
   * Catalog and capabilities JSON, kept separate so a reused runtime skips re-parsing and keeps its validator
   * cache warm. Sent with `configKey` when the child may not hold it yet, and alone for a pair that is not frozen.
   */
  readonly config?: string;
  readonly request: string;
  readonly limits: Limits;
  /** Set when the runtime is kept between renders (`reuse: "package"`): the package hash. */
  readonly key?: string;
};

/**
 * Several renders in one message. The child renders them in order and answers each by its id, as for a single
 * `render`, so the host's deadline for a job starts when the job before it is answered.
 */
export type BatchRequest = { readonly type: "batch"; readonly jobs: readonly RenderRequest[] };

export type EngineFailure = {
  readonly error: string;
  /** A thrown sandbox value. When absent, the diagnostic came from the engine or transport. */
  readonly thrownName?: string;
};

export type ChildMessage =
  | { readonly type: "ready" }
  /** `exhausted`: the runtime's memory was full when the render ended. */
  | { readonly type: "result"; readonly id: number; readonly json: string; readonly exhausted?: true }
  | ({ readonly type: "result"; readonly id: number } & EngineFailure)
  /** The render named a `configKey` the child does not hold: the host sends the configuration and asks again. */
  | { readonly type: "config-unknown"; readonly id: number };

/** The configurations a child keeps, least recently used evicted first. */
export const MAX_CONFIGS = 32;

export type Reason = "timeout" | "memory" | "stack";

/**
 * Which limit a QuickJS message names. The engine reports a stopped render as an ordinary message
 * rather than a distinct error, so the host classifies by text: a widget that throws the same words only
 * changes the kind of its own failure.
 */
export function limitOf(message: string): Reason | undefined {
  if (/\binterrupted\b/i.test(message)) return "timeout";
  if (/stack overflow|maximum call stack/i.test(message)) return "stack";
  if (/out of memory|string too long|too large|invalid array length/i.test(message)) return "memory";
  return undefined;
}
