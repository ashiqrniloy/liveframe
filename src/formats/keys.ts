// The closed key grammar a node's `keys` field is written in (spec §9). One table, one parser: the validator, the
// surface core and the adapters all read chords through `parseChord`, and no pattern is ever built from tree data.
import { type Infer, obj, str } from "../schema.ts";

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const DIGITS = "0123456789".split("");
const FUNCTION_KEYS = Array.from({ length: 12 }, (_, i) => `f${i + 1}`);
/** Named keys, by chord name, with the name `aria-keyshortcuts` and `KeyboardEvent.key` give them. */
const NAMED: Readonly<Record<string, string>> = {
  enter: "Enter",
  escape: "Escape",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
};
/** Punctuation keys. They take no `shift`, which changes the character a layout gives them (spec §9). */
export const PUNCTUATION_KEYS = [",", ".", "/", ";", "'", "[", "]", "-", "=", "`", "\\"] as const;
const PUNCTUATION: ReadonlySet<string> = new Set(PUNCTUATION_KEYS);
/** Every key a chord may end in. `tab` is not one (focus order is the user's) and `+` is the separator. */
export const CHORD_KEYS: readonly string[] = [
  ...LETTERS,
  ...DIGITS,
  ...FUNCTION_KEYS,
  ...Object.keys(NAMED),
  ...PUNCTUATION_KEYS,
];
const KEYS: ReadonlySet<string> = new Set(CHORD_KEYS);

/** The most shortcuts one node may carry, and one tree (spec §10). */
export const MAX_NODE_SHORTCUTS = 8;
export const MAX_TREE_SHORTCUTS = 64;
/** The longest shortcut label, in characters. */
export const MAX_SHORTCUT_LABEL = 80;
/** The longest chord text: `ctrl+alt+shift+backspace`. Longer text is never parsed. */
const MAX_CHORD_LENGTH = 24;

/** A parsed chord. `mod` is Command on Apple platforms and Control elsewhere; `ctrl` is Control everywhere. */
export type Chord = {
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly key: string;
};

/** One shortcut entry. */
export const shortcutSchema = obj(
  { event: str({ maxLength: 64, pattern: "^on[A-Z][A-Za-z]*$" }) },
  {
    scope: str({ maxLength: 7, enum: ["surface", "node"] }),
    label: str({ minLength: 1, maxLength: MAX_SHORTCUT_LABEL }),
  },
);
/**
 * One shortcut a node declares (spec §9): the node's own value-less event it raises, whether it listens across the
 * surface (the default) or only while focus is in the node, and a label for a shortcut sheet.
 */
export type Shortcut = Infer<typeof shortcutSchema>;

/**
 * Reads `[mod+|ctrl+][alt+][shift+]<key>`, modifiers in that order only, so one chord has one spelling (spec §9).
 * `undefined` for any text outside the grammar.
 */
export function parseChord(text: string): Chord | undefined {
  if (typeof text !== "string" || text.length === 0 || text.length > MAX_CHORD_LENGTH) return undefined;
  const parts = text.split("+");
  const key = parts.pop() as string;
  if (!KEYS.has(key)) return undefined;
  let i = 0;
  const mod = parts[i] === "mod" && ++i > 0;
  const ctrl = !mod && parts[i] === "ctrl" && ++i > 0;
  const alt = parts[i] === "alt" && ++i > 0;
  const shift = parts[i] === "shift" && ++i > 0;
  if (i !== parts.length || (shift && PUNCTUATION.has(key))) return undefined;
  return { mod, ctrl, alt, shift, key };
}

/** The chord's one spelling. */
export function chordText(chord: Chord): string {
  const head = chord.mod ? "mod+" : chord.ctrl ? "ctrl+" : "";
  return `${head}${chord.alt ? "alt+" : ""}${chord.shift ? "shift+" : ""}${chord.key}`;
}

/** The chord as two nodes compete for it: `mod` and `ctrl` are both Control off Apple platforms (spec §10). */
export function conflictText(chord: Chord): string {
  return chordText(chord.mod ? { ...chord, mod: false, ctrl: true } : chord);
}

/** The chord as an `aria-keyshortcuts` value: `mod+s` is `Meta+S` on Apple platforms and `Control+S` elsewhere. */
export function ariaKeyShortcuts(chord: Chord, options: { readonly apple: boolean }): string {
  const parts: string[] = [];
  if (chord.mod) parts.push(options.apple ? "Meta" : "Control");
  if (chord.ctrl) parts.push("Control");
  if (chord.alt) parts.push("Alt");
  if (chord.shift) parts.push("Shift");
  const { key } = chord;
  // Letters and function keys are written upper-case (`S`, `F1`); punctuation and digits are themselves.
  parts.push(NAMED[key] ?? key.toUpperCase());
  return parts.join("+");
}

const alternatives = (keys: readonly string[]) => keys.map((key) => key.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&"));
/** The grammar as a Unicode-mode pattern, for the published JSON Schema only; built from the table above, never from data. */
export const CHORD_PATTERN = `^(?:(?:mod|ctrl)\\+)?(?:alt\\+)?(?:(?:shift\\+)?(?:${alternatives(
  CHORD_KEYS.filter((key) => !PUNCTUATION.has(key)),
).join("|")})|(?:${alternatives(PUNCTUATION_KEYS).join("|")}))$`;

/** What a chord outside the grammar is told it should be. */
export const CHORD_EXPECTED =
  "a chord [mod+|ctrl+][alt+][shift+]<key>, modifiers in that order, with a key from a-z, 0-9, f1-f12, enter, " +
  "escape, space, backspace, delete, home, end, pageup, pagedown, up, down, left, right or , . / ; ' [ ] - = ` \\ " +
  "(no shift with punctuation)";

type Letter =
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j"
  | "k"
  | "l"
  | "m"
  | "n"
  | "o"
  | "p"
  | "q"
  | "r"
  | "s"
  | "t"
  | "u"
  | "v"
  | "w"
  | "x"
  | "y"
  | "z";
type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
type FunctionKey = "f1" | "f2" | "f3" | "f4" | "f5" | "f6" | "f7" | "f8" | "f9" | "f10" | "f11" | "f12";
type NamedKey =
  | "enter"
  | "escape"
  | "space"
  | "backspace"
  | "delete"
  | "home"
  | "end"
  | "pageup"
  | "pagedown"
  | "up"
  | "down"
  | "left"
  | "right";
type Head = "" | "mod+" | "ctrl+";
type Alt = "" | "alt+";
/** Every chord the grammar accepts, as a type, so an SDK author's typo fails to compile (spec §7.2). */
export type ChordName =
  | `${Head}${Alt}${"" | "shift+"}${Letter | Digit | FunctionKey | NamedKey}`
  | `${Head}${Alt}${(typeof PUNCTUATION_KEYS)[number]}`;

/** A node's `keys` field: 1 to 8 shortcuts by chord. Structure only; the compiled validator owns the rest (spec §10). */
export const keysSchema = {
  type: "object",
  minProperties: 1,
  maxProperties: MAX_NODE_SHORTCUTS,
  propertyNames: { pattern: CHORD_PATTERN },
  additionalProperties: shortcutSchema,
} as const;
/**
 * A node's `keys` as the SDK types it (spec §7.2): chords from the grammar, each naming one of `E`, the kind's
 * events that carry nothing.
 */
export type Shortcuts<E extends string = string> = {
  readonly [C in ChordName]?: Omit<Shortcut, "event"> & { readonly event: E };
};
