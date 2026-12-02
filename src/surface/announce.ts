// The surface's announcement queue (spec §11): the accessible half of a toast or a status line. The queue is data
// here; each adapter draws the live regions and hands the core a `Speaker` once they can be heard.
import { RendererError } from "./registry.ts";

export type AnnouncePriority = "polite" | "assertive";

/** Writes `text` to the live region of `priority`; an empty string clears it. */
export type Speaker = (text: string, priority: AnnouncePriority) => void;

type Timers = {
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

type Queued = { readonly nodeId: string; readonly text: string; readonly priority: AnnouncePriority };

/** The most messages held; the oldest is dropped past it. */
export const ANNOUNCE_QUEUE = 8;
/** The longest message, in code points. */
export const ANNOUNCE_LENGTH = 256;
/** How long a message stays in its region, and the silence before the next, so a repeat is spoken again. */
export const ANNOUNCE_GAP_MS = 150;

export type Announcements = {
  announce(nodeId: string, message: unknown, options: unknown): void;
  /** Starts speaking through `speaker`; the returned function stops, keeping what is still queued. */
  speak(speaker: Speaker): () => void;
};

function invalid(nodeId: string, pointer: string, message: string, expected: string): never {
  throw new RendererError([{ kind: "invalid-prop", pointer, nodeId, message, expected }]);
}

/** Checks `message` and `options` the way `emit` checks a value: an implementation bug throws. */
function checked(nodeId: string, message: unknown, options: unknown): Queued {
  if (typeof message !== "string" || message.length === 0 || [...message].length > ANNOUNCE_LENGTH)
    invalid(nodeId, "/message", "Invalid announcement", `a string of 1 to ${ANNOUNCE_LENGTH} code points`);
  const priority = (options as { priority?: unknown } | undefined)?.priority ?? "polite";
  if (priority !== "polite" && priority !== "assertive")
    invalid(nodeId, "/priority", "Invalid announcement priority", '"polite" or "assertive"');
  return { nodeId, text: message, priority };
}

export function createAnnouncements(
  timers: () => Timers | undefined,
  dropped: (nodeId: string) => void,
): Announcements {
  const queue: Queued[] = [];
  let speaker: Speaker | undefined;
  /** The pending step while a message is showing or the gap after it runs. */
  let pending: { readonly timers: Timers; handle: unknown } | undefined;

  function pump(): void {
    while (speaker && !pending) {
      const next = queue.shift();
      if (!next) return;
      const say = speaker;
      say(next.text, next.priority);
      const clock = timers();
      // Without timers each message is written at once, in order; a repeat is then not spoken again.
      if (!clock) continue;
      const step: { readonly timers: Timers; handle: unknown } = { timers: clock, handle: undefined };
      pending = step;
      step.handle = clock.setTimeout(() => {
        say("", next.priority);
        step.handle = clock.setTimeout(() => {
          pending = undefined;
          pump();
        }, ANNOUNCE_GAP_MS);
      }, ANNOUNCE_GAP_MS);
    }
  }

  return {
    announce(nodeId, message, options) {
      queue.push(checked(nodeId, message, options));
      if (queue.length > ANNOUNCE_QUEUE) {
        const oldest = queue.shift();
        if (oldest) dropped(oldest.nodeId);
      }
      pump();
    },
    speak(next) {
      speaker = next;
      pump();
      return () => {
        if (speaker !== next) return;
        speaker = undefined;
        if (pending) pending.timers.clearTimeout(pending.handle);
        pending = undefined;
      };
    },
  };
}
