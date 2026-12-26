import { expect, test } from "bun:test";
import * as liveframe from "@arnilo/liveframe";
import * as surface from "@arnilo/liveframe/surface";
import { assertSelfContained } from "../../scripts/release/bundle-check.ts";

const bundle = new URL("../../dist/surface.bundle.js", import.meta.url);

test("surface_bundle_is_self_contained", async () => {
  assertSelfContained(await Bun.file(bundle).text());
  expect(Object.keys(await import(bundle.href)).sort()).toEqual(
    [...new Set([...Object.keys(liveframe), ...Object.keys(surface)])].sort(),
  );
});

// A name exported by both would silently leave the namespace: `export *` drops an ambiguous one.
test("surface_bundle_names_do_not_collide", () => {
  expect(Object.keys(surface).filter((name) => name in liveframe)).toEqual([]);
});

// Plan 059's budget: what a client without a browser ships.
test("surface_bundle_stays_within_its_size", async () => {
  const bytes = new Uint8Array(await Bun.file(bundle).arrayBuffer());
  expect(bytes.length).toBeLessThanOrEqual(256 << 10);
  expect(Bun.gzipSync(bytes).length).toBeLessThanOrEqual(88 << 10);
});
