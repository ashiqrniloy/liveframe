// The keyboard guards both adapters share (spec §11): a shortcut never fires while composing or on a repeat, from a
// text control without a modifier, or on a disabled, inert or absent element, and the library adds no listener
// outside the surface's wrapper and portal.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { chordOf } from "../dom/keys.ts";
import { launchBrowser } from "./fixtures/browser.ts";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/dom-keys-client.ts", import.meta.url).pathname],
    target: "browser",
    conditions: ["liveframe:source"],
  });
  if (!build.success) throw new AggregateError(build.logs);
  const bundle = await build.outputs[0]?.text();
  if (!bundle) throw new Error("Missing bundle");
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Keys</title></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
  page = await browser.newPage();
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.keysTest);
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

type Init = { key: string; code: string } & Partial<
  Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "isComposing" | "repeat", boolean>
>;
const save: Init = { key: "s", code: "KeyS", ctrlKey: true };
const press = (target: string, init: Init) =>
  page.evaluate(({ target, init }) => window.keysTest.press(target, init), { target, init });
const reset = () =>
  page.evaluate(() => {
    const button = document.getElementById("p:root/save");
    const box = document.getElementById("p:root/box");
    if (!button || !box) throw new Error("Missing fixture");
    button.removeAttribute("disabled");
    button.removeAttribute("aria-disabled");
    box.removeAttribute("inert");
  });

test("shortcut_dispatches_from_the_wrapper_and_the_portal_and_prevents_the_default", async () => {
  const fromWrapper = await press("p:root/save", save);
  expect(fromWrapper.calls).toEqual([{ key: "mod+s", focused: "root/save", raised: true }]);
  expect(fromWrapper.prevented).toBe(true);
  const fromPortal = await press("p:root/menu", save);
  expect(fromPortal.calls).toEqual([{ key: "mod+s", focused: "root/menu", raised: true }]);
  // No document-level listener: a chord with focus outside the surface is the app's.
  expect((await press("outside", save)).calls).toEqual([]);
});

test("shortcut_skips_disabled_inert_composing_and_repeat", async () => {
  expect((await press("p:root/save", { ...save, isComposing: true })).calls).toEqual([]);
  expect((await press("p:root/save", { ...save, repeat: true })).calls).toEqual([]);
  for (const [name, setup] of [
    ["disabled", "button.setAttribute('disabled', '')"],
    ["aria-disabled", "button.setAttribute('aria-disabled', 'true')"],
    ["inert", "box.setAttribute('inert', '')"],
  ] as const) {
    await page.evaluate((setup) => {
      const button = document.getElementById("p:root/save");
      const box = document.getElementById("p:root/box");
      new Function("button", "box", setup)(button, box);
    }, setup);
    const outcome = await press("p:root/menu", save);
    await reset();
    // Off Apple platforms Control also tries the `ctrl+` spelling; neither raises.
    expect({ name, prevented: outcome.prevented, raised: outcome.calls.some((call) => call.raised) }).toEqual({
      name,
      prevented: false,
      raised: false,
    });
    expect(outcome.calls[0]).toEqual({ key: "mod+s", focused: "root/menu", raised: false });
  }
  // An absent element fails closed.
  await page.evaluate(() => document.getElementById("p:root/save")?.setAttribute("id", "p:root/gone"));
  expect((await press("p:root/menu", save)).prevented).toBe(false);
  await page.evaluate(() => document.getElementById("p:root/gone")?.setAttribute("id", "p:root/save"));
  expect((await press("p:root/menu", save)).prevented).toBe(true);
});

test("shortcut_does_not_fire_in_a_text_input_without_a_modifier", async () => {
  expect((await press("p:root/field", { key: "n", code: "KeyN" })).calls).toEqual([]);
  expect((await press("p:root/field", { key: "N", code: "KeyN", shiftKey: true })).calls).toEqual([]);
  // With `mod` it does fire; a bare key outside a text control fires too.
  expect((await press("p:root/field", save)).prevented).toBe(true);
  expect((await press("p:root/save", { key: "n", code: "KeyN" })).calls).toEqual([
    { key: "n", focused: "root/save", raised: true },
  ]);
});

test("shortcut_does_not_fire_when_typing_in_a_nested_shadow_text_input", async () => {
  // When keydown bubbles out of an open shadow root, `event.target` retargets to the host; `composedPath()[0]`
  // keeps the inner `<input>`, so bare letters do not trip an outer surface's shortcut while typing.
  expect((await press("shadow-field", { key: "n", code: "KeyN" })).calls).toEqual([]);
  expect((await press("shadow-field", { key: "N", code: "KeyN", shiftKey: true })).calls).toEqual([]);
  expect((await press("shadow-field", save)).prevented).toBe(true);
});

test("chord_of_reads_key_then_the_physical_letter_or_digit", () => {
  const event = (init: Partial<KeyboardEvent>) => ({
    key: "",
    code: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...init,
  });
  const off = { apple: false };
  const on = { apple: true };
  expect(chordOf(event({ key: "s", ctrlKey: true }), off)).toBe("mod+s");
  expect(chordOf(event({ key: "s", metaKey: true }), on)).toBe("mod+s");
  expect(chordOf(event({ key: "s", ctrlKey: true }), on)).toBe("ctrl+s");
  // The Windows or Super key spells nothing, and Command with Control is no chord.
  expect(chordOf(event({ key: "s", metaKey: true }), off)).toBeUndefined();
  expect(chordOf(event({ key: "s", metaKey: true, ctrlKey: true }), on)).toBeUndefined();
  // A layout's own letter wins (AZERTY's A on the physical Q); Alt on macOS and other scripts fall back to `code`.
  expect(chordOf(event({ key: "a", code: "KeyQ", ctrlKey: true }), off)).toBe("mod+a");
  expect(chordOf(event({ key: "Ω", code: "KeyZ", altKey: true }), on)).toBe("alt+z");
  expect(chordOf(event({ key: "ф", code: "KeyA", ctrlKey: true }), off)).toBe("mod+a");
  expect(chordOf(event({ key: "!", code: "Digit1", shiftKey: true }), off)).toBe("shift+1");
  expect(chordOf(event({ key: "S", code: "KeyS", shiftKey: true, ctrlKey: true }), off)).toBe("mod+shift+s");
  expect(chordOf(event({ key: "ArrowUp", code: "ArrowUp", altKey: true }), off)).toBe("alt+up");
  expect(chordOf(event({ key: " ", code: "Space" }), off)).toBe("space");
  expect(chordOf(event({ key: "F5", code: "F5" }), off)).toBe("f5");
  expect(chordOf(event({ key: "/", code: "Slash", ctrlKey: true }), off)).toBe("mod+/");
  // Punctuation takes no shift, and keys outside the grammar spell nothing.
  expect(chordOf(event({ key: "?", code: "Slash", shiftKey: true }), off)).toBeUndefined();
  expect(chordOf(event({ key: "Tab", code: "Tab" }), off)).toBeUndefined();
  expect(chordOf(event({ key: "Shift", code: "ShiftLeft", shiftKey: true }), off)).toBeUndefined();
});
