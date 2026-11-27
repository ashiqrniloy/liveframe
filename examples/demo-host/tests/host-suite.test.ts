import { afterAll, beforeAll, describe, test } from "bun:test";
import { hostSuite } from "@arnilo/liveframe/conformance";
import { capabilities } from "../app.ts";
import { startHost } from "../server.ts";
import { cleanup, client, type Host, hello, tempDir } from "./host.ts";

let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  await api.install(await hello());
  await api.place("home", { name: "Ada" });
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

/** A refusal is a 4xx answer, or an answer the library reported as `intent-refused` (a duplicate, a busy key). */
const refusals = () => host.events.filter((event) => event.type === "intent-refused").length;

describe("demo_host_passes_host_suite", () => {
  const cases = hostSuite({
    // The demo has one signed-in viewer and no session to tell apart, so the cross-session case is skipped.
    sessions: ["ada", "ada"],
    open: async () => (await api.surface("home")).tree,
    async post(intent, origin) {
      const before = refusals();
      const response = await api.intent("home", intent, origin);
      await response.text();
      return { refused: response.status !== 200 || refusals() > before };
    },
    dispatched: () => host.dispatched(),
    hold: () => host.hold(),
    capabilities,
    // No demo action is marked `confirm: true`.
    skip: ["host_refuses_another_sessions_surface", "host_refuses_an_unconfirmed_action"],
  });
  for (const c of cases) test(c.name, c.run, c.timeout);
});
