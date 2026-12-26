// Browser half of `conformance-dom-browser.test.ts`: the app-owned page for `/conformance/dom`.
import { domConformancePage } from "../../conformance/dom/index.ts";
import {
  domImplementations,
  domPageOptions,
  domSlotImplementations,
  domSlotPageOptions,
  forwarded,
} from "./conformance-dom.ts";
import {
  archiveAction,
  attachAction,
  conformanceCatalog,
  removeAction,
  structuredCatalog,
} from "./conformance-intents.ts";

const contradiction = ".lf_button_default_root{min-height:1rem;display:block}";
const compoundAction = "tasks.claim";
const fromLocalAction = "tasks.escalate";
const params = new URL(location.href).searchParams;
const mode = params.get("mutant") ?? "";
const element = params.get("element") === "1";
// `no-rate`: a renderer that ignores `debounceMs`, as one built from the catalog without it would.
// `slots=1`: the slot run, over a catalog with a slot kind (plan 053 Task 9a).
const page =
  params.get("slots") === "1"
    ? domConformancePage({ ...domSlotPageOptions, implementations: domSlotImplementations(mode) })
    : domConformancePage({
        ...domPageOptions,
        // `parts…`: a catalog with a structure table, beside app CSS that contradicts it in `parts-css`.
        catalog: mode.startsWith("parts") ? structuredCatalog : conformanceCatalog(mode !== "no-rate"),
        ...(mode === "parts-css" ? { sheets: [contradiction] } : {}),
        implementations: domImplementations(mode),
        ...(element ? { element: true } : {}),
      });
const emissions = page.emissions;
// Resource subjects: one that hides a rejected page from `onEvent`, and one that sends an intent per page read.
if (mode === "hide-rejected") {
  const events = page.events;
  page.events = () => events().filter((e) => e.type !== "resource-rejected");
}
// View subjects: one that never passes the stored map to the surface, and one that hides a dropped value.
if (mode === "forget-view") {
  const configure = page.configure;
  page.configure = ({ viewState: _ignored, ...settings }) => configure(settings);
}
if (mode === "hide-dropped") {
  const events = page.events;
  page.events = () => events().filter((e) => e.type !== "view-dropped");
}
if (mode === "page-intent")
  page.emissions = () => [
    ...emissions(),
    ...page.requests().map(() => ({
      intent: { type: "setState" as const, key: "page", value: 1 },
      origin: { surfaceId: "resources", revision: 1, nodeId: "root/rows", event: "onPage" },
    })),
  ];
// Upload subjects: one that hides a rejected upload from `onEvent`, and one that loses the uploaded handle's intent.
if (mode === "hide-upload-rejected") {
  const events = page.events;
  page.events = () => events().filter((e) => e.type !== "upload-rejected");
}
if (mode === "lose-upload")
  page.emissions = () => emissions().filter((e) => !(e.intent.type === "action" && e.intent.name === attachAction));
// Broken pages: each changes what the host channel receives, or what the page draws, as a renderer with that
// defect would.
if (mode === "forward-local") page.emissions = () => [...emissions(), ...structuredClone(forwarded)] as never;
if (mode === "post-local")
  page.emissions = () =>
    emissions().map((e) =>
      e.intent.type === "action" && e.intent.name === compoundAction
        ? { ...e, intent: { ...e.intent, local: [{ key: "open", value: true }] } }
        : e,
    );
if (mode === "unfilled")
  page.emissions = () =>
    emissions().map((e) =>
      e.intent.type === "action" && e.intent.name === fromLocalAction
        ? { ...e, intent: { ...e.intent, args: { id: "t1" }, fromLocal: { reason: "title" } } }
        : e,
    );
if (mode === "ignore-keep-last") {
  const mount = page.mount;
  page.mount = (input, styles) => mount(input, styles);
}
// `forward-navigate`: a renderer that sends a navigation to the host instead of the app's router.
if (mode === "forward-navigate") {
  const navigations = page.navigations;
  page.navigations = () => [];
  page.emissions = () => [
    ...emissions(),
    ...navigations().map(({ to, origin }) => ({ intent: { type: "navigate", to } as never, origin })),
  ];
}
// `partial-selection`: a renderer that sends the bulk action with the selection's keys dropped.
if (mode === "partial-selection")
  page.emissions = () =>
    emissions().map((e) =>
      e.intent.type === "action" && e.intent.name === archiveAction
        ? { ...e, intent: { ...e.intent, args: { ...e.intent.args, selection: { mode: "exclude", keys: [] } } } }
        : e,
    );
// Intent-boundary subjects: one that sends a confirm-required action no one confirmed, one that drops the
// confirmed mark, and one whose host answers at once so the second emit goes out at the old revision.
if (mode === "ungated")
  page.emissions = () => [
    ...emissions(),
    ...page.events().flatMap((e) =>
      e.type === "emit-rejected" && e.reason === "no-confirm"
        ? [
            {
              intent: { type: "action" as const, name: removeAction, args: { id: "t1" } },
              origin: { surfaceId: "confirm", revision: 1, nodeId: e.nodeId, event: e.event },
            },
          ]
        : [],
    ),
  ];
if (mode === "unconfirmed")
  page.emissions = () => emissions().map(({ intent, origin: { confirmed: _c, ...origin } }) => ({ intent, origin }));
if (mode === "no-queue") {
  const configure = page.configure;
  page.configure = (settings) => configure({ ...settings, hold: false });
}
