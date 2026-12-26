/** The wire format id stamped on every UI tree (spec §9). */
export const LIVEFRAME_FORMAT = "liveframe/1" as const;

export { type ResolvedDesign, type ResolvedPart, resolveDesign } from "./design.ts";
export { type LiveframeError, LiveframeFailure, type Result } from "./errors.ts";
export { auditContrast, type ContrastFinding } from "./formats/audit.ts";
export {
  type Capabilities,
  type CollectionResource,
  capabilitiesFor,
  type FileResource,
  type Resource,
  validateCapabilities,
} from "./formats/capabilities.ts";
export {
  type Catalog,
  classifyCatalogChange,
  type Definition,
  defineComponent,
  validateCatalog,
} from "./formats/catalog.ts";
export {
  type DesignSystem,
  type DesignSystemContext,
  type DesignValue,
  type Recipe,
  type RecipeKey,
  type ResolvedRecipe,
  validateDesignSystem,
} from "./formats/design-system.ts";
export { type SelectionItems, selectionSchema } from "./formats/events.ts";
export { ariaRoles, recipeProperties, semantics, states, styleProps } from "./formats/fixed.ts";
export { bindSources, type Manifest, validateManifest } from "./formats/manifest.ts";
export type { Structure, StructureEntry } from "./formats/structure.ts";
export { type Theme, validateTheme } from "./formats/theme.ts";
export type {
  Intent,
  IntentOrigin,
  Json,
  LocalIntent,
  LocalWrite,
  NavigateIntent,
  NodeRef,
  TreeIntent,
  UiNode,
  UiTree,
} from "./formats/tree.ts";
export { type PatchOp, type TreePatch, validateTreePatch } from "./formats/tree-patch.ts";
export {
  decodeUrlState,
  encodeUrlState,
  type UrlStateOptions,
  type UrlStatePair,
} from "./formats/url-state.ts";
export { type Vocabulary, validateVocabulary } from "./formats/vocabulary.ts";
export { type ResolvedRecipes, resolveRecipes } from "./resolve.ts";
export {
  arr,
  bool,
  checkValue,
  type Handle,
  handle,
  type Infer,
  int,
  isLanguageSchema,
  type LanguageSchema,
  num,
  obj,
  type ResourceKind,
  sourceOutcome,
  str,
  union,
} from "./schema.ts";
export { type LocaleRecord, localeRecordSchema } from "./template/format.ts";
export { checkUrl, type UrlRule } from "./url.ts";
export { type CompiledValidator, type CompileValidatorOptions, compileValidator } from "./validate/compile.ts";
export { checkOffered } from "./validate/offered.ts";
export { applyPatch, diffTrees } from "./validate/patch.ts";
export { validatePatched } from "./validate/patched.ts";
export { slotNames } from "./validate/slots.ts";
export type { ValidateTreeOptions } from "./validate/tree.ts";
