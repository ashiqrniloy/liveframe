import { hydrateRoot } from "react-dom/client";
import type { Intent, IntentOrigin } from "../../index.ts";
import { lateText, StreamDocument } from "./react-streaming.tsx";
import { validator } from "./react-surface.tsx";

// The late boundary's data, already resolved on the client, so it hydrates as soon as its markup arrives.
const ready = Object.assign(Promise.resolve(lateText), { status: "fulfilled", value: lateText });
const emissions: { intent: Intent; origin: IntentOrigin }[] = [];
const errors: string[] = [];
// The revision of every tree the surface validated.
const checked: unknown[] = [];
const validateTree = validator.validateTree;
Object.assign(validator, {
  validateTree: (...args: Parameters<typeof validateTree>) => {
    const [input] = args;
    checked.push(input && typeof input === "object" && "revision" in input ? input.revision : undefined);
    return validateTree(...args);
  },
});
let arrive: ((tree: unknown) => void) | undefined;
let hydrated = false;
const serverNodes = [...document.querySelectorAll("#app [data-lf-theme] *")];

declare global {
  interface Window {
    streamTest: {
      hydrated(): boolean;
      arrive(tree: unknown): void;
      emissions(): { intent: Intent; origin: IntentOrigin }[];
      errors(): string[];
      checked(): unknown[];
      retained(): boolean;
    };
  }
}
window.streamTest = {
  hydrated: () => hydrated,
  arrive: (tree) => arrive?.(tree),
  emissions: () => emissions,
  errors: () => errors,
  checked: () => checked,
  retained: () => serverNodes.length > 0 && serverNodes.every((node) => node.isConnected),
};
hydrateRoot(
  document,
  <StreamDocument
    ready={ready}
    onIntent={(intent, origin) => void emissions.push({ intent, origin })}
    onArrive={(set) => {
      arrive = set;
    }}
    onSurfaceHydrated={() => {
      hydrated = true;
    }}
  />,
  { onRecoverableError: (error) => void errors.push(String(error)) },
);
