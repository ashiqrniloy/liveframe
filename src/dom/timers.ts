// The browser adapters' timers for rated events (spec §11): the platform's, wrapped so a call never depends on
// `this` being the global object.
export const platformTimers = Object.freeze({
  setTimeout: (run: () => void, ms: number): unknown => setTimeout(run, ms),
  clearTimeout: (handle: unknown): void => clearTimeout(handle as ReturnType<typeof setTimeout>),
});
