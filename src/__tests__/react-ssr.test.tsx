import { expect, test } from "bun:test";
import { Writable } from "node:stream";
import { type ReactNode, Suspense } from "react";
import { renderToString } from "react-dom/server";
import { renderToPipeableStream } from "react-dom/server.node";
import type { UiTree } from "../index.ts";
import agentHome from "./fixtures/proof/agent-home.tree.json" with { type: "json" };
import { hydrationTree, renderer, surfaceProps } from "./fixtures/react-surface.tsx";

test("server_renders_fallback_for_invalid_tree", () => {
  let calls = 0;
  const { Surface } = renderer(() => calls++);
  const html = renderToString(<Surface {...surfaceProps} tree={hydrationTree("invalid")} />);
  expect(html).toContain("<p>Unavailable</p>");
  expect(html).not.toContain("Hydrated");
  expect(calls).toBe(0);
});

test("ssr_throw_path_is_specified", () => {
  const { Surface } = renderer();
  expect(() => renderToString(<Surface {...surfaceProps} tree={hydrationTree("throw")} />)).toThrow("Broken primitive");
  let html: string;
  try {
    html = renderToString(<Surface {...surfaceProps} tree={hydrationTree("throw")} />);
  } catch {
    html = renderToString(surfaceProps.fallback);
  }
  expect(html).toBe("<p>Unavailable</p>");
});

test("server_portal_is_undefined_and_overlay_waits_for_mount", () => {
  const portals: [string, unknown][] = [];
  const { Surface } = renderer((kind, input) => {
    if ("portal" in input) portals.push([kind, input.portal]);
  });
  const html = renderToString(<Surface {...surfaceProps} tree={hydrationTree("valid")} />);
  // Only the declared dialog is given `portal`, and the server has none to give.
  expect(portals).toEqual([["dialog", undefined]]);
  expect(html).toContain("Hydrated");
  expect(html).not.toContain('role="dialog"');
  expect(html).not.toContain("Overlay content");
  expect(html).toContain('data-lf-portal=""></div>');
});

test("agent_home_server_render_time_is_recorded", () => {
  const { Surface } = renderer();
  const start = performance.now();
  const html = renderToString(<Surface {...surfaceProps} tree={agentHome as UiTree} />);
  console.log(`Agent-home SSR (test-local implementations): ${(performance.now() - start).toFixed(2)} ms`);
  expect(html).toContain("lf_stack_default_root");
  expect(html).not.toContain("Unavailable");
});

test("keep_last_without_a_tree_draws_the_fallback", () => {
  let calls = 0;
  const { Surface } = renderer(() => calls++);
  const html = renderToString(<Surface {...surfaceProps} invalid="keep-last" tree={hydrationTree("invalid")} />);
  expect(html).toContain("<p>Unavailable</p>");
  expect(html).not.toContain("data-lf-stale");
  expect(html).not.toContain("aria-busy");
  expect(calls).toBe(0);
});

/**
 * The whole response `renderToPipeableStream` pipes from `onAllReady`, as a Node server sends it. The suite and the
 * progressive browser test use the readable form.
 */
function streamed(element: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    const decoder = new TextDecoder();
    let html = "";
    const sink = new Writable({
      write(chunk: Uint8Array, _encoding, done) {
        html += decoder.decode(chunk, { stream: true });
        done();
      },
      final(done) {
        resolve(html + decoder.decode());
        done();
      },
    });
    const { pipe } = renderToPipeableStream(<Suspense fallback={null}>{element}</Suspense>, {
      onAllReady: () => pipe(sink),
      onShellError: reject,
      onError: reject,
    });
  });
}

test("surface_streams_inside_suspense_with_the_same_markup", async () => {
  const kinds: string[] = [];
  const { Surface } = renderer((kind) => kinds.push(kind));
  const surface = <Surface {...surfaceProps} tree={hydrationTree("valid")} />;
  const plain = renderToString(surface);
  const html = renderToString(<Suspense fallback={null}>{surface}</Suspense>);
  expect(html).toContain(plain);
  kinds.splice(0, kinds.length / 2);
  const drawn = kinds.splice(0);
  expect(await streamed(surface)).toBe(html);
  // The streamed render calls each implementation once, as renderToString does.
  expect(kinds).toEqual(drawn);
  expect(drawn).toEqual(["stack", "text", "button", "dialog"]);
});

test("invalid_tree_streams_the_fallback", async () => {
  let calls = 0;
  const { Surface } = renderer(() => calls++);
  const html = await streamed(<Surface {...surfaceProps} tree={hydrationTree("invalid")} />);
  expect(html).toContain("<p>Unavailable</p>");
  expect(html).not.toContain("Hydrated");
  expect(calls).toBe(0);
});

test("server_markup_omits_portal_content", async () => {
  const { Surface } = renderer();
  const html = await streamed(<Surface {...surfaceProps} tree={hydrationTree("valid")} />);
  expect(html).toContain("Hydrated");
  expect(html).not.toContain('role="dialog"');
  expect(html).not.toContain("Overlay content");
  expect(html).toContain('data-lf-portal=""></div>');
});

test("server_markup_keeps_in_tree_overlay_content", async () => {
  const { Surface } = renderer(() => {}, { inTree: true });
  const html = await streamed(<Surface {...surfaceProps} tree={hydrationTree("valid")} />);
  expect(html).toContain('role="dialog" aria-label="Hydration overlay"');
  expect(html).toContain("Overlay content");
  expect(html).toContain('data-lf-portal=""></div>');
  expect(renderToString(<Surface {...surfaceProps} tree={hydrationTree("valid")} />)).toContain("Overlay content");
});

test("streamed_throw_inside_a_boundary_is_reported_and_left_to_the_client", async () => {
  const { Surface } = renderer();
  const surface = <Surface {...surfaceProps} tree={hydrationTree("throw")} />;
  // Inside a boundary: `onError` reports it, the boundary's fallback streams and the client renders the boundary.
  const errors: unknown[] = [];
  const html = await new Promise<string>((resolve, reject) => {
    let out = "";
    const sink = new Writable({
      write(chunk: Uint8Array, _encoding, done) {
        out += new TextDecoder().decode(chunk);
        done();
      },
      final(done) {
        resolve(out);
        done();
      },
    });
    const { pipe } = renderToPipeableStream(<Suspense fallback={<p>Loading</p>}>{surface}</Suspense>, {
      onAllReady: () => pipe(sink),
      onShellError: reject,
      onError: (error) => void errors.push(error),
    });
  });
  expect(String(errors[0])).toContain("Broken primitive");
  expect(html).toContain("<p>Loading</p>");
  expect(html).not.toContain("Commit");
  // Outside any boundary the shell fails.
  const shell = await new Promise<unknown>((resolve) => {
    renderToPipeableStream(surface, { onShellError: resolve, onError: () => {} });
  });
  expect(String(shell)).toContain("Broken primitive");
});
