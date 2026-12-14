// The template widget subpath (spec §7.6): host-API-free validation and the expression language.
export type {
  Expr,
  Template,
  TemplateComponent,
  TemplateIntent,
  TemplateLocalWrite,
  TemplateNode,
} from "./document.ts";
export { validateTemplate } from "./document.ts";
export { checkExpression, evaluate } from "./expr.ts";
export { patchTemplate, TEMPLATE_PATCH_LIMITS, type TemplatePatchOp } from "./patch.ts";
export type { TemplateLimits, TemplateRenderOptions } from "./render.ts";
export { renderTemplate } from "./render.ts";
export type { ExprType } from "./scope.ts";
