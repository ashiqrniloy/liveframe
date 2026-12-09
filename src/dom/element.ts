// The packaged `<lf-surface>` custom element over `/dom` (spec §11, §13): a thin shell over `mount`.
// Importing this module registers nothing; call `defineSurfaceElement(renderer, defaults?)` explicitly.
import type { SurfaceSnapshot } from "../surface/index.ts";
import { RendererError } from "../surface/registry.ts";
import type { DomRenderer, DomSurface, MountOptions } from "./renderer.ts";

export { RendererError };

type Identity = { readonly id: string; readonly version: string };

/** Options for `<lf-surface>.options`: `MountOptions`, plus optional lists the `theme` and `design-system` attributes pick from. */
export type SurfaceElementOptions = MountOptions & {
  /** Themes the `theme` attribute (`id@version`) may select. Omitted, only `theme` is recognised. */
  readonly themes?: readonly Identity[];
  /** Design systems the `design-system` attribute (`id@version`) may select. Omitted, only `designSystem` is recognised. */
  readonly designSystems?: readonly Identity[];
};

/** Defaults passed to `defineSurfaceElement`. */
export type SurfaceElementDefaults = {
  /** Custom element tag name (default `"lf-surface"`). */
  readonly tag?: string;
  /** Default isolation mode when neither the `isolation` attribute nor `options.isolation` sets one (default `"shadow"`). */
  readonly isolation?: "shadow" | "none";
};

/** The `<lf-surface>` custom element instance. */
export interface SurfaceElement extends HTMLElement {
  /** Everything `mount` takes, plus optional `themes` and `designSystems` lists for the string attributes. */
  options: SurfaceElementOptions | undefined;
  /** The current UI tree: validates and draws through `update`, or is kept until the element connects. */
  tree: unknown;
  /** The mounted surface's current snapshot (including `shortcuts` on screen), or undefined while disconnected. */
  snapshot(): SurfaceSnapshot | undefined;
  /** Dispatches a shortcut chord through the mounted surface, or returns false while disconnected. */
  shortcut(key: string, focusedNodeId?: string): boolean;
}

/** Constructor returned by `defineSurfaceElement`. */
export type SurfaceElementConstructor = {
  new (): SurfaceElement;
  readonly observedAttributes: readonly string[];
};

const OBSERVED = ["theme", "design-system", "transparency", "isolation"] as const;
const keyOf = (identity: Identity) => `${identity.id}@${identity.version}`;

function findIdentity(value: string, fallback: Identity, list?: readonly Identity[]): Identity | undefined {
  const candidates = list ?? [fallback];
  return candidates.find((entry) => keyOf(entry) === value);
}

function hasIdentity(target: Identity, fallback: Identity, list?: readonly Identity[]): boolean {
  const key = keyOf(target);
  return (list ?? [fallback]).some((entry) => keyOf(entry) === key);
}

function pickOption<A extends string, B extends string>(
  value: string | null,
  current: A | B | undefined,
  a: A,
  b: B,
): A | B | undefined {
  if (value === null) return undefined;
  if (value === a) return a;
  if (value === b) return b;
  return current;
}

/**
 * Registers a custom element (default `<lf-surface>`) over a `/dom` renderer and returns its class (spec §11).
 * Importing this module registers nothing. Throws `RendererError` if the tag is already defined or invalid.
 */
export function defineSurfaceElement(
  renderer: DomRenderer,
  defaults?: SurfaceElementDefaults,
): SurfaceElementConstructor {
  const tag = defaults?.tag ?? "lf-surface";
  const defaultIsolation = defaults?.isolation ?? "shadow";
  if (defaultIsolation !== "shadow" && defaultIsolation !== "none")
    throw new RendererError([
      {
        kind: "invalid-prop",
        pointer: "/isolation",
        message: `Unknown isolation mode: ${String(defaultIsolation)}`,
        expected: '"shadow" or "none"',
      },
    ]);
  if (typeof customElements === "undefined" || typeof HTMLElement === "undefined")
    throw new RendererError([
      { kind: "invalid-prop", pointer: "/tag", message: "Custom elements require a browser DOM" },
    ]);
  if (customElements.get(tag))
    throw new RendererError([
      { kind: "duplicate-key", pointer: "/tag", message: `Custom element tag is already defined: ${tag}` },
    ]);

  class LiveframeSurfaceElement extends HTMLElement implements SurfaceElement {
    static readonly observedAttributes = OBSERVED;

    #options: SurfaceElementOptions | undefined;
    #tree: unknown;
    #hasTree = false;
    #surface: DomSurface | undefined;
    #mountedValidator: MountOptions["validator"] | undefined;
    #mountedIsolation: "shadow" | "none" | undefined;
    #connected = false;
    #theme: Identity | undefined;
    #designSystem: Identity | undefined;
    #transparency: "auto" | "reduced" | undefined;
    #isolation: "shadow" | "none" | undefined;

    constructor() {
      super();
      this.#upgrade("options");
      this.#upgrade("tree");
    }

    /** Promotes own properties set before the element upgraded through the prototype setters. */
    #upgrade(name: "options" | "tree"): void {
      if (!Object.hasOwn(this, name)) return;
      const value = this[name];
      delete (this as unknown as Record<string, unknown>)[name];
      (this as unknown as Record<string, unknown>)[name] = value;
    }

    get options(): SurfaceElementOptions | undefined {
      return this.#options;
    }

    set options(value: SurfaceElementOptions | undefined) {
      this.#options = value;
      this.#syncAttributes();
      if (!this.#connected) return;
      if (!value) {
        this.#dispose();
        return;
      }
      if (!this.#surface) {
        this.#mount();
        return;
      }
      const nextIsolation = this.#effectiveIsolation(value);
      if (value.validator !== this.#mountedValidator || nextIsolation !== this.#mountedIsolation) {
        this.#mount();
        return;
      }
      const { validator: _validator, isolation: _isolation, ...rest } = this.#resolved(value);
      this.#surface.set(rest);
    }

    get tree(): unknown {
      return this.#tree;
    }

    set tree(value: unknown) {
      this.#tree = value;
      this.#hasTree = true;
      this.#surface?.update(value);
    }

    snapshot(): SurfaceSnapshot | undefined {
      return this.#surface?.snapshot();
    }

    shortcut(key: string, focusedNodeId?: string): boolean {
      return this.#surface?.shortcut(key, focusedNodeId) ?? false;
    }

    connectedCallback(): void {
      this.#connected = true;
      this.#syncAttributes();
      if (this.#options) this.#mount();
    }

    disconnectedCallback(): void {
      this.#connected = false;
      this.#dispose();
    }

    attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
      this.#applyAttribute(name, newValue);
      if (!this.#connected || !this.#options || !this.#surface) return;
      if (name === "isolation") {
        const nextIsolation = this.#effectiveIsolation(this.#options);
        if (nextIsolation !== this.#mountedIsolation) this.#mount();
        return;
      }
      const { validator: _validator, isolation: _isolation, ...rest } = this.#resolved(this.#options);
      this.#surface.set(rest);
    }

    #applyAttribute(name: string, value: string | null): void {
      if (name === "theme") this.#theme = this.#pickTheme(value);
      else if (name === "design-system") this.#designSystem = this.#pickDesignSystem(value);
      else if (name === "transparency") this.#transparency = pickOption(value, this.#transparency, "auto", "reduced");
      else if (name === "isolation") this.#isolation = pickOption(value, this.#isolation, "shadow", "none");
    }

    #pickTheme(value: string | null): Identity | undefined {
      if (value === null) return undefined;
      if (!this.#options) return this.#theme;
      return findIdentity(value, this.#options.theme, this.#options.themes) ?? this.#theme;
    }

    #pickDesignSystem(value: string | null): Identity | undefined {
      if (value === null) return undefined;
      if (!this.#options) return this.#designSystem;
      return findIdentity(value, this.#options.designSystem, this.#options.designSystems) ?? this.#designSystem;
    }

    #syncAttributes(): void {
      const options = this.#options;
      if (!options) return;
      if (this.#theme && !hasIdentity(this.#theme, options.theme, options.themes)) this.#theme = undefined;
      if (this.#designSystem && !hasIdentity(this.#designSystem, options.designSystem, options.designSystems))
        this.#designSystem = undefined;
      for (const name of OBSERVED) this.#applyAttribute(name, this.getAttribute(name));
    }

    #effectiveIsolation(options: SurfaceElementOptions): "shadow" | "none" {
      return this.#isolation ?? options.isolation ?? defaultIsolation;
    }

    #resolved(options: SurfaceElementOptions): MountOptions {
      const { themes: _themes, designSystems: _designSystems, ...base } = options;
      return {
        ...base,
        theme: this.#theme ?? base.theme,
        designSystem: this.#designSystem ?? base.designSystem,
        ...(this.#transparency !== undefined ? { transparency: this.#transparency } : {}),
        isolation: this.#effectiveIsolation(options),
      };
    }

    #mount(): void {
      this.#dispose();
      const options = this.#options;
      if (!options) return;
      const resolved = this.#resolved(options);
      const isolation = resolved.isolation ?? defaultIsolation;
      // A shadow root cannot be detached once created: switching back to `"none"` clears its sheets and projects
      // light-DOM children through a slot, while switching back to `"shadow"` removes the slot before `mount` reuses it.
      if (this.shadowRoot) {
        if (isolation === "none") {
          this.shadowRoot.adoptedStyleSheets = [];
          this.shadowRoot.replaceChildren(this.ownerDocument.createElement("slot"));
        } else {
          this.shadowRoot.replaceChildren();
        }
      }
      this.#mountedValidator = resolved.validator;
      this.#mountedIsolation = isolation;
      this.#surface = renderer.mount(this, resolved);
      if (this.#hasTree) this.#surface.update(this.#tree);
    }

    #dispose(): void {
      this.#surface?.dispose();
      this.#surface = undefined;
      this.#mountedValidator = undefined;
      this.#mountedIsolation = undefined;
    }
  }

  try {
    customElements.define(tag, LiveframeSurfaceElement);
  } catch {
    throw new RendererError([{ kind: "invalid-prop", pointer: "/tag", message: `Invalid custom element tag: ${tag}` }]);
  }
  return LiveframeSurfaceElement;
}
