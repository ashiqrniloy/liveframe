import type { Capabilities } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { Manifest } from "../formats/manifest.ts";
import { type CompiledValidator, compileValidator } from "../validate/compile.ts";

/** Validators kept per `(catalog, capabilities)` and key with `urlHosts`, least recently used evicted first. */
const MAX_VALIDATORS = 64;
const validators = new WeakMap<Catalog, WeakMap<Capabilities, Map<string, CompiledValidator>>>();

/**
 * Compiles a validator once per key and keeps the 64 most recently used. The key must
 * identify the manifest: a verified package hash for the runners, the manifest's
 * canonical JSON for `renderModule`.
 */
export function compiledValidator(
  options: {
    readonly catalog: Catalog;
    readonly capabilities: Capabilities;
    readonly manifest: Manifest;
    readonly urlHosts?: readonly string[];
  },
  manifestKey: string,
): CompiledValidator {
  // Two deployments with one manifest never share a validator; a list that is not JSON fails in the compile.
  const key = options.urlHosts === undefined ? manifestKey : `${manifestKey}\n${hostsKey(options.urlHosts)}`;
  let byCapabilities = validators.get(options.catalog);
  if (!byCapabilities) {
    byCapabilities = new WeakMap();
    validators.set(options.catalog, byCapabilities);
  }
  let byKey = byCapabilities.get(options.capabilities);
  if (!byKey) {
    byKey = new Map();
    byCapabilities.set(options.capabilities, byKey);
  }
  const cached = byKey.get(key);
  if (cached) {
    byKey.delete(key);
    byKey.set(key, cached);
    return cached;
  }
  const validator = compileValidator(options);
  byKey.set(key, validator);
  if (byKey.size > MAX_VALIDATORS) {
    const oldest = byKey.keys().next();
    if (!oldest.done) byKey.delete(oldest.value);
  }
  return validator;
}

/**
 * The one validator this copy of the library keeps for a verified package under an install: the host's R9,
 * the reference runners and a custom runner's host half all receive the same object, so a tree one of them
 * accepted is not walked again by another (spec §7.5, §7.7 R9). `hash` must be the package's verified hash.
 */
export function validatorFor(
  install: {
    readonly catalog: Catalog;
    readonly capabilities: Capabilities;
    readonly manifest: Manifest;
    readonly urlHosts?: readonly string[];
  },
  hash: string,
): CompiledValidator {
  return compiledValidator(install, hash);
}

function hostsKey(urlHosts: unknown): string {
  try {
    return JSON.stringify(urlHosts) ?? "";
  } catch {
    return "";
  }
}

/** @internal For tests only; the cache is not part of the published surface. */
export function cachedValidatorCount(catalog: Catalog, capabilities: Capabilities): number {
  return validators.get(catalog)?.get(capabilities)?.size ?? 0;
}
