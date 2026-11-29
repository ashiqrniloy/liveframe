// A whole document streamed by the server and hydrated by `react-streaming-client.tsx`: the surface in one Suspense
// boundary and a sibling boundary whose content the server sends late.
import { Suspense, use, useEffect, useState } from "react";
import type { Intent, IntentOrigin } from "../../index.ts";
import { hydrationTree, renderer, surfaceProps, validator } from "./react-surface.tsx";

export const lateText = "Late content";
export const { Surface } = renderer();

function Late({ ready }: { ready: Promise<string> }) {
  return <p id="late">{use(ready)}</p>;
}

/** Runs `effect` once its boundary has hydrated; draws nothing, so the server's markup is the same. */
function Hydrated({ effect }: { effect?: (() => void) | undefined }) {
  useEffect(() => effect?.(), [effect]);
  return null;
}

export type StreamProps = {
  ready: Promise<string>;
  onIntent?: ((intent: Intent, origin: IntentOrigin) => void) | undefined;
  /** Receives the setter a later tree arrives through. */
  onArrive?: ((arrive: (tree: unknown) => void) => void) | undefined;
  onSurfaceHydrated?: (() => void) | undefined;
};

/**
 * Holds the tree inside the surface's boundary, so an arrival re-renders only that boundary. State held above a
 * still-pending sibling would re-render it, and React would drop that sibling's server markup and draw it afresh.
 */
function LiveSurface({ onIntent, onArrive }: Pick<StreamProps, "onIntent" | "onArrive">) {
  const [tree, setTree] = useState<unknown>(() => hydrationTree("valid"));
  useEffect(() => onArrive?.(setTree), [onArrive]);
  return <Surface {...surfaceProps} validator={validator} tree={tree} onIntent={onIntent ?? (() => {})} />;
}

export function StreamDocument({ ready, onIntent, onArrive, onSurfaceHydrated }: StreamProps) {
  return (
    <html lang="en">
      <head>
        <title>Streamed surface</title>
      </head>
      <body>
        <div id="app">
          <Suspense fallback={<p id="surface-pending">Loading surface</p>}>
            <LiveSurface onIntent={onIntent} onArrive={onArrive} />
            <Hydrated effect={onSurfaceHydrated} />
          </Suspense>
          <Suspense fallback={<p id="late-pending">Loading</p>}>
            <Late ready={ready} />
          </Suspense>
        </div>
      </body>
    </html>
  );
}
