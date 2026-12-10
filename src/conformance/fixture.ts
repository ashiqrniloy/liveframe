import { int, LiveframeFailure, obj, type Result, validateCapabilities, validateCatalog } from "../index.ts";
import { pack } from "../pack/index.ts";

export function value<T>(result: Result<T>): T {
  if (!result.ok) throw new LiveframeFailure(result.errors);
  return result.value;
}

export function storeFixture() {
  const options = {
    catalog: value(
      validateCatalog({
        format: "liveframe-catalog/1",
        catalogId: "conformance@1",
        description: "Store conformance fixture",
        vocabulary: {
          colourRoles: [],
          surfaceRoles: [],
          fillableRoles: [],
          typographyRoles: ["body"],
          surfaceTypography: "body",
          space: [],
          radius: [],
          size: [],
          breakpoints: [],
          tones: {},
        },
        definitions: [],
      }),
    ),
    capabilities: value(validateCapabilities({ format: "liveframe-capabilities/1", actions: {}, sources: {} })),
  };
  const pkg = value(
    pack(
      {
        files: { "entry.ts": 'throw new Error("Store fixtures must never execute"); export default () => null;' },
        entry: "entry.ts",
        manifest: {
          format: "liveframe-manifest/1",
          id: "conformance",
          version: "1",
          catalogId: options.catalog.catalogId,
          params: obj({}),
          state: obj({ count: int() }),
          initialState: { count: 0 },
          context: obj({}),
          sources: {},
          actions: [],
        },
        scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
      },
      options,
    ),
  );
  const placement = {
    id: "home",
    slot: "main",
    widget: { id: pkg.manifest.id, version: pkg.manifest.version },
    params: {},
  };
  const style = { kind: "theme" as const, id: "conformance", version: "1", body: { nested: [1] } };
  return { options, pkg, placement, style };
}

/**
 * A widget with one optional `count` param, placed as `reader` with `count` bound to the state of the
 * `storeFixture` placement (spec §7.4). Its code is never executed.
 */
export function boundFixture() {
  const { options, pkg: base, placement: source } = storeFixture();
  const manifest = { ...base.manifest, id: "conformance.reader", params: obj({}, { count: int() }) };
  const files = { "entry.ts": 'throw new Error("Store fixtures must never execute"); export default () => null;' };
  const pkg = value(pack({ files, entry: "entry.ts", manifest, scenarios: base.scenarios }, options));
  const reader = {
    id: "reader",
    slot: "side",
    widget: { id: manifest.id, version: manifest.version },
    params: {},
    bind: { count: { placement: source.id, state: "count", default: 0 } },
  };
  return { options, pkg, source, reader };
}

/**
 * A library package and a widget that pins it (spec §7.3). Like the other fixtures their code is
 * never executed; `loadPlacement` only verifies the pins.
 */
export function libraryFixture() {
  const { options, pkg: base, placement } = storeFixture();
  const manifest = { ...base.manifest, id: "conformance.lib", version: "1", exports: ["answer"] };
  const library = value(
    pack(
      {
        files: {
          "entry.ts":
            'throw new Error("Store fixtures must never execute"); export const answer = 42; export default () => null;',
        },
        entry: "entry.ts",
        manifest,
        scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
      },
      options,
    ),
  );
  const dependent = value(
    pack(
      {
        files: {
          "entry.ts": 'import { answer } from "liveframe:lib/conformance.lib@1"; export default () => answer;',
        },
        entry: "entry.ts",
        manifest: { ...base.manifest, id: "conformance.dependent" },
        scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
      },
      { ...options, libraries: [library] },
    ),
  );
  return {
    options,
    library,
    dependent,
    placement: { ...placement, widget: { id: dependent.manifest.id, version: dependent.manifest.version } },
  };
}
