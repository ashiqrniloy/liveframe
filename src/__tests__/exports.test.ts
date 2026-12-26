import { expect, test } from "bun:test";
import type {
  CompiledValidator,
  CompileValidatorOptions,
  LiveframeError,
  Result,
  UiTree,
  ValidateTreeOptions,
} from "@arnilo/liveframe";
import * as liveframe from "@arnilo/liveframe";
import * as authoring from "@arnilo/liveframe/authoring";
import type { ConformanceCase } from "@arnilo/liveframe/conformance";
import * as conformance from "@arnilo/liveframe/conformance";
import * as conformanceDom from "@arnilo/liveframe/conformance/dom";
import * as conformanceReact from "@arnilo/liveframe/conformance/react";
import * as css from "@arnilo/liveframe/css";
import * as dom from "@arnilo/liveframe/dom";
import * as domElement from "@arnilo/liveframe/dom/element";
import * as host from "@arnilo/liveframe/host";
import * as pack from "@arnilo/liveframe/pack";
import * as preview from "@arnilo/liveframe/preview";
import * as capture from "@arnilo/liveframe/preview/capture";
import * as previewReact from "@arnilo/liveframe/preview/react";
import * as worker from "@arnilo/liveframe/preview/worker";
import * as react from "@arnilo/liveframe/react";
import * as runnerKit from "@arnilo/liveframe/runner-kit";
import type {
  Component,
  DeepReadonly,
  Element,
  Intent,
  Json,
  RenderLimits,
  RenderOptions,
  WidgetProps,
} from "@arnilo/liveframe/sdk";
import * as sdk from "@arnilo/liveframe/sdk";
import * as sdkGen from "@arnilo/liveframe/sdk/gen";
import type { JSX as DevJSX } from "@arnilo/liveframe/sdk/jsx-dev-runtime";
import * as devRuntime from "@arnilo/liveframe/sdk/jsx-dev-runtime";
import type { JSX } from "@arnilo/liveframe/sdk/jsx-runtime";
import * as runtime from "@arnilo/liveframe/sdk/jsx-runtime";
import * as store from "@arnilo/liveframe/store";
import * as fileStore from "@arnilo/liveframe/store/fs";
import * as surface from "@arnilo/liveframe/surface";
import * as template from "@arnilo/liveframe/template";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalog from "./fixtures/proof/catalog.json" with { type: "json" };
import designSystem from "./fixtures/proof/certified.design-system.json" with { type: "json" };
import theme from "./fixtures/proof/certified.theme.json" with { type: "json" };

test("surface_bundle_subpath_resolves", () => {
  expect(import.meta.resolve("@arnilo/liveframe/surface.bundle.js")).toBe(
    new URL("../../dist/surface.bundle.js", import.meta.url).href,
  );
});

test("validator_bundle_subpath_resolves", () => {
  expect(import.meta.resolve("@arnilo/liveframe/validator.bundle.js")).toBe(
    new URL("../../dist/validator.bundle.js", import.meta.url).href,
  );
});

test("exports_resolve_package_json_and_conformance_data", () => {
  const root = new URL("../../", import.meta.url);
  expect(import.meta.resolve("@arnilo/liveframe/package.json")).toBe(new URL("package.json", root).href);
  expect(import.meta.resolve("@arnilo/liveframe/conformance/corpus/ui-tree/docs/valid.json")).toBe(
    new URL("conformance/corpus/ui-tree/docs/valid.json", root).href,
  );
  expect(import.meta.resolve("@arnilo/liveframe/conformance/patch/diff.json")).toBe(
    new URL("conformance/patch/diff.json", root).href,
  );
  expect(import.meta.resolve("@arnilo/liveframe/conformance/override/resolve.json")).toBe(
    new URL("conformance/override/resolve.json", root).href,
  );
  expect(import.meta.resolve("@arnilo/liveframe/conformance/hash/packages.json")).toBe(
    new URL("conformance/hash/packages.json", root).href,
  );
});

test("css_exports_are_pinned", () => {
  expect(Object.keys(css).sort()).toEqual([
    "baseCss",
    "colourVar",
    "designSystemCss",
    "extensionVar",
    "registeredProperties",
    "slotClass",
    "structureCss",
    "styleDeclarations",
    "surfaceAttributes",
    "themeCss",
    "valueVar",
  ]);
});

test("host_export_surface", () => {
  expect(Object.keys(host).sort()).toEqual([
    "createSession",
    "dependents",
    "handleIntent",
    "linked",
    "memoryServedStore",
    "renderCache",
    "renderPlacement",
    "renderPlacements",
    "reviveServed",
    "toServedRecord",
    "validateServedRecord",
  ]);
});

test("surface_export_surface", () => {
  expect(Object.keys(surface).sort()).toEqual(["ariaKeyShortcuts", "createSurfaceCore", "createTransport"]);
});

test("react_export_surface", () => {
  expect(Object.keys(react).sort()).toEqual([
    "RendererError",
    "childKey",
    "createRenderer",
    "dragSource",
    "dropTarget",
    "implement",
    "reorderable",
  ]);
});

test("dom_export_surface", () => {
  expect(Object.keys(dom).sort()).toEqual([
    "RendererError",
    "applePlatform",
    "childKey",
    "chordOf",
    "createDomRenderer",
    "disposeOverlays",
    "dragSource",
    "dropTarget",
    "implement",
    "openOverlay",
    "place",
    "reorderable",
  ]);
  // One error class: a DOM host catches what a React host catches.
  expect(dom.RendererError).toBe(react.RendererError);
});

test("dom_element_export_surface", () => {
  expect(Object.keys(domElement).sort()).toEqual(["RendererError", "defineSurfaceElement"]);
  expect(domElement.RendererError).toBe(dom.RendererError);
});

test("renderer_error_is_a_value_export", () => {
  const failed = (() => {
    try {
      react.createRenderer({ catalog, implementations: [] });
    } catch (error) {
      return error;
    }
  })();
  expect(react.RendererError).toBeInstanceOf(Function);
  expect(failed).toBeInstanceOf(react.RendererError);
  expect(failed).toBeInstanceOf(liveframe.LiveframeFailure);
  expect(failed).toBeInstanceOf(Error);
  const { errors } = failed as InstanceType<typeof react.RendererError>;
  // One per catalog kind, bounded like every other error list.
  expect(catalog.definitions.length).toBeGreaterThan(20);
  expect(errors).toHaveLength(20);
  expect(errors[0]).toMatchObject({ kind: "catalog-mismatch", pointer: "/catalog/definitions/0/kind" });
  expect((failed as Error).name).toBe("RendererError");
});

test("install_failures_throw_liveframe_failure", () => {
  const thrown = (run: () => unknown): InstanceType<typeof liveframe.LiveframeFailure> => {
    try {
      run();
    } catch (error) {
      if (error instanceof liveframe.LiveframeFailure) return error;
      throw error;
    }
    throw new Error("Expected a LiveframeFailure");
  };
  function value<T>(result: Result<T>): T {
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.value;
  }
  const installedCatalog = value(liveframe.validateCatalog(catalog));
  const context = { catalog: installedCatalog, registry: {} };
  const installedSystem = value(liveframe.validateDesignSystem(designSystem, context));

  const compiler = thrown(() => liveframe.compileValidator({ catalog: {}, capabilities, manifest }));
  expect(compiler.errors[0]).toMatchObject({ kind: "invalid-document", pointer: "/format" });
  expect(compiler.message).toBe(compiler.errors.map((error) => `${error.pointer}: ${error.message}`).join("\n"));

  const resolver = thrown(() =>
    liveframe.resolveRecipes({ ...installedSystem, recipes: {} } as typeof installedSystem, context),
  );
  expect(resolver.errors).toContainEqual(expect.objectContaining({ kind: "incomplete-design-system" }));

  const style = thrown(() => css.styleDeclarations({ bogus: 1 }, installedCatalog));
  expect(style.errors).toEqual([
    {
      kind: "invalid-prop",
      pointer: "/style/bogus",
      message: "Undeclared style prop: bogus",
      expected: "a declared style prop",
    },
  ]);
});

test("liveframe_failure_message_is_bounded", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({
    kind: "invalid-prop" as const,
    pointer: `/items/${i}`,
    message: "Expected a string",
  }));
  const failure = new liveframe.LiveframeFailure(many);
  expect(failure.errors).toHaveLength(20);
  expect(failure.message.split("\n")).toHaveLength(20);
  expect(failure.message.startsWith("/items/0: Expected a string\n")).toBe(true);
});

test("css_public_return_types", () => {
  function value<T>(result: Result<T>): T {
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.value;
  }
  const installedCatalog = value(liveframe.validateCatalog(catalog));
  const installedTheme = value(liveframe.validateTheme(theme, installedCatalog.vocabulary));
  const context = { catalog: installedCatalog, registry: {} };
  const installedSystem = value(liveframe.validateDesignSystem(designSystem, context));
  const tree: UiTree = {
    format: liveframe.LIVEFRAME_FORMAT,
    catalogId: installedCatalog.catalogId,
    surfaceId: "main",
    revision: 1,
    root: { id: "root", kind: "button", props: { label: "Claim" } },
  };
  const sheets: Result<string>[] = [
    css.baseCss(installedCatalog),
    css.themeCss(installedTheme, installedCatalog),
    css.designSystemCss(installedSystem, context),
  ];
  const declarations: { style: Record<string, string>; classes: readonly string[] } = css.styleDeclarations(
    { gap: "space.2" },
    installedCatalog,
  );
  const attributes: { class: string; "data-lf-theme": string; "data-lf-ds": string } = css.surfaceAttributes({
    theme: installedTheme,
    designSystem: installedSystem,
    tree,
  });
  const names: string[] = [
    css.slotClass("button", "primary", "root"),
    css.colourVar("text.primary"),
    css.valueVar("space.2"),
  ];
  expect(sheets.every((sheet) => sheet.ok)).toBe(true);
  expect(declarations.style.gap).toBe(`var(${names[2]})`);
  expect(attributes["data-lf-theme"]).toBe(`${theme.id}@${theme.version}`);
});

test("sdk_export_surface", () => {
  expect(Object.keys(sdk).sort()).toEqual([
    "Fragment",
    "action",
    "ephemeralManifest",
    "ex",
    "jsx",
    "jsxs",
    "local",
    "navigate",
    "normalizeStrictElements",
    "normalizeStrictTemplate",
    "primitive",
    "ref",
    "render",
    "renderBound",
    "renderElements",
    "self",
    "shown",
    "state",
    "streamElements",
  ]);
  expect(Object.keys(runtime).sort()).toEqual(["Fragment", "jsx", "jsxs"]);
  expect(Object.keys(devRuntime).sort()).toEqual(["Fragment", "jsxDEV"]);
  expect(sdk.jsx).toBe(runtime.jsx);
  expect(sdk.jsxs).toBe(runtime.jsxs);
  expect(sdk.Fragment).toBe(devRuntime.Fragment);
});

test("exports_list_sdk_gen", () => {
  expect(Object.keys(sdkGen).sort()).toEqual([
    "generate",
    "generateDefinitions",
    "generateDigest",
    "generateElementsSchema",
    "generateTemplateSchema",
  ]);
});

test("sdk_public_types", () => {
  const limits: RenderLimits = { nodes: 10, depth: 4, bytes: 4096 };
  const options: RenderOptions = {
    validator: liveframe.compileValidator({ catalog, capabilities, manifest }),
    surfaceId: "main",
    revision: 1,
    limits,
  };
  const props: WidgetProps<
    Record<string, never>,
    { selected: string },
    Record<string, never>,
    Record<string, never>
  > = {
    params: {},
    state: { selected: "a" },
    data: {},
    context: {},
    actions: {},
  };
  const selected: DeepReadonly<{ selected: string }> = props.state;
  const json: Json = selected;
  const intent: Intent = sdk.state.set("selected", json);
  const Label: Component<{ text: string }> = sdk.primitive("text");
  const element: Element = runtime.jsx(Label, { text: "Hello" });
  const jsxElement: JSX.Element = element;
  const devElement: DevJSX.Element = devRuntime.jsxDEV(Label, { text: "Hello" });
  const key: JSX.IntrinsicAttributes = { key: "label" };
  const children: DevJSX.ElementChildrenAttribute = { children: element };
  const intrinsic: keyof JSX.IntrinsicElements extends never ? true : false = true;
  expect([
    options.limits,
    intent.type,
    jsxElement.type,
    devElement.type,
    key.key,
    children.children,
    intrinsic,
  ]).toHaveLength(7);
});

test("root_export_surface", () => {
  expect(Object.keys(liveframe).sort()).toEqual(
    [
      "LIVEFRAME_FORMAT",
      "LiveframeFailure",
      "applyPatch",
      "ariaRoles",
      "auditContrast",
      "diffTrees",
      "validatePatched",
      "validateTreePatch",
      "arr",
      "bool",
      "checkUrl",
      "checkValue",
      "classifyCatalogChange",
      "compileValidator",
      "checkOffered",
      "defineComponent",
      "handle",
      "int",
      "isLanguageSchema",
      "localeRecordSchema",
      "union",
      "num",
      "obj",
      "sourceOutcome",
      "recipeProperties",
      "resolveDesign",
      "resolveRecipes",
      "selectionSchema",
      "slotNames",
      "semantics",
      "states",
      "str",
      "styleProps",
      "validateCapabilities",
      "capabilitiesFor",
      "validateCatalog",
      "validateDesignSystem",
      "validateManifest",
      "bindSources",
      "encodeUrlState",
      "decodeUrlState",
      "validateTheme",
      "validateVocabulary",
    ].sort(),
  );
});

test("compiled_validator_has_only_the_two_members", () => {
  const validator = liveframe.compileValidator({ catalog, capabilities, manifest });
  // `render()` reads the build facts through a module-private WeakMap; nothing of them is
  // published, and the root exports no name for them.
  expect(Object.keys(validator).sort()).toEqual(["checkNode", "validateTree"]);
  expect(Object.keys(liveframe).filter((name) => /build|structure|facts|node/i.test(name))).toEqual([]);
  expect("NodeCheck" in liveframe).toBe(false);
  expect("NodeCheckSink" in liveframe).toBe(false);
});

test("public_validator_types_support_error_guided_repairs", () => {
  const inputs: CompileValidatorOptions = { catalog, capabilities, manifest };
  const validator: CompiledValidator = liveframe.compileValidator(inputs);
  const check: CompiledValidator["checkNode"] = validator.checkNode;
  const errors: LiveframeError[] = [];
  const sink: Parameters<CompiledValidator["checkNode"]>[2] = { errors, maxErrors: 20 };
  const root = { id: "root", kind: "button", props: { label: 7 } };
  expect(check(root, "/root", sink)).toBe(false);
  expect(errors[0]).toMatchObject({ kind: "invalid-prop", nodeId: "root", pointer: "/root/props/label" });

  const options: ValidateTreeOptions = { limits: { nodes: 5000, depth: 64, bytes: 1048576 }, maxErrors: 20 };
  const tree = {
    format: liveframe.LIVEFRAME_FORMAT,
    catalogId: catalog.catalogId,
    surfaceId: "main",
    revision: 1,
    root,
  };
  const rejected: Result<UiTree> = validator.validateTree(tree, options);
  expect(rejected.ok).toBe(false);
  const repaired = { ...tree, root: { ...root, props: { label: "Claim" } } };
  const accepted: Result<UiTree> = validator.validateTree(repaired, options);
  expect(accepted).toEqual({ ok: true, value: repaired });
});

test("subpath_export_surfaces", () => {
  expect(Object.keys(conformanceReact).sort()).toEqual(["conformancePage", "rendererBrowserSuite", "rendererSuite"]);
  expect(Object.keys(conformanceDom).sort()).toEqual(["domConformancePage", "domRendererBrowserSuite"]);
  expect(Object.keys(conformance).sort()).toEqual([
    "ConformanceFailure",
    "catalogSuite",
    "designSystemSuite",
    "hostSuite",
    "nativeRendererSuite",
    "runnerSuite",
    "servedSuite",
    "storeSuite",
  ]);
  const cases: ConformanceCase[] = conformance.storeSuite({ create: store.memoryStore });
  expect(cases).toHaveLength(36);
  expect(Object.keys(previewReact).sort()).toEqual(["Preview"]);
  expect(Object.keys(fileStore).sort()).toEqual(["fileStore"]);
  expect(Object.keys(preview).sort()).toEqual(["createPreview", "inProcessRunner", "renderAll", "templateRunner"]);
  expect(Object.keys(worker).sort()).toEqual(["workerRunner"]);
  expect(Object.keys(pack).sort()).toEqual([
    "canonicalJson",
    "checkPackages",
    "classifyPackageChange",
    "outcomeScenarios",
    "pack",
    "packageHash",
    "rebindDependencies",
    "renderKey",
    "validateScenario",
    "validateWidgetPackageShape",
    "verifyPackage",
  ]);
  expect(Object.keys(store).sort()).toEqual([
    "diffPlacement",
    "loadPlacement",
    "memoryStore",
    "rebasePlacement",
    "recordMigrations",
    "resolvePlacement",
    "validatePlacement",
    "validatePlacementHistory",
    "validatePlacementOverride",
    "validateState",
    "validateStyleRecord",
    "verifiedPackages",
    "verifyPlacementInputs",
  ]);
});

test("package_license_is_mit", async () => {
  const manifest = (await Bun.file(new URL("../../package.json", import.meta.url)).json()) as { license?: string };
  expect(manifest.license).toBe("MIT");
  const text = await Bun.file(new URL("../../LICENSE", import.meta.url)).text();
  expect(text.startsWith("MIT License\n\nCopyright (c) 2026 Niloy Rahman\n")).toBe(true);
  expect(text).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
  expect(text).toContain("copies or substantial portions of the Software.");
});

test("exports_list_preview_capture", () => {
  expect(Object.keys(capture).sort()).toEqual([
    "CaptureError",
    "capture",
    "captureRequestAllowed",
    "playwrightBackend",
  ]);
});

test("authoring_export_surface", () => {
  expect(Object.keys(authoring).sort()).toEqual(["createAuthoring"]);
});

test("runner_kit_export_surface", () => {
  expect(Object.keys(runnerKit).sort()).toEqual([
    "linkPackage",
    "renderModule",
    "renderTemplatePackage",
    "validatorFor",
  ]);
  expect(Object.keys(template).sort()).toEqual([
    "TEMPLATE_PATCH_LIMITS",
    "checkExpression",
    "evaluate",
    "patchTemplate",
    "renderTemplate",
    "validateTemplate",
  ]);
});

test("tree_patch_types_and_schema_are_public", () => {
  const patch: import("@arnilo/liveframe").TreePatch = {
    format: "liveframe/tree-patch/1",
    catalogId: "test@1",
    surfaceId: "s",
    base: 0,
    revision: 1,
    ops: [] satisfies import("@arnilo/liveframe").PatchOp[],
  };
  expect(liveframe.validateTreePatch(patch).ok).toBe(true);
  expect(import.meta.resolve("@arnilo/liveframe/schemas/tree-patch.json")).toBe(
    new URL("../../schemas/tree-patch.json", import.meta.url).href,
  );
});
