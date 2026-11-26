// The browser adapters' intent id source (spec §8): 22 bytes from `crypto.getRandomValues`, which, unlike
// `crypto.randomUUID`, browsers also give to pages that are not secure contexts.
import { intentIdFrom } from "../surface/core.ts";

export function randomIntentId(): string {
  return intentIdFrom(crypto.getRandomValues(new Uint8Array(22)));
}
