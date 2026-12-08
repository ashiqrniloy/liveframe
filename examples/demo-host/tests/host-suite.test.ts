import { afterAll, beforeAll, describe, test } from "bun:test";
import { type HostSuiteOptions, hostSuite } from "@arnilo/liveframe/conformance";
import { capabilities } from "../app.ts";
import { startHost } from "../server.ts";
import { readTemplateDraft } from "../widgets/draft.ts";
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
  await api.install(await readTemplateDraft(new URL("../widgets/log/", import.meta.url).pathname));
  await api.place("log", {}, { id: "log", version: "1.0.0" });
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

/** A refusal is a 4xx answer, or an answer the library reported as `intent-refused` (a duplicate, a busy key). */
const refusals = () => host.events.filter((event) => event.type === "intent-refused").length;

/** The suite's options over one placement's surface. */
const options = (placement: string): HostSuiteOptions<string> => ({
  // The demo has one signed-in viewer and no session to tell apart, so the cross-session case is skipped.
  sessions: ["ada", "ada"],
  open: async () => (await api.surface(placement)).tree,
  async post(intent, origin) {
    const before = refusals();
    const response = await api.intent(placement, intent, origin);
    await response.text();
    return { refused: response.status !== 200 || refusals() > before };
  },
  dispatched: () => host.dispatched(),
  hold: () => host.hold(),
  capabilities,
});

describe("demo_host_passes_host_suite", () => {
  const cases = hostSuite({
    ...options("home"),
    // No demo action is marked `confirm: true`. The home surface offers no handle; the log surface runs that case below.
    skip: [
      "host_refuses_another_sessions_surface",
      "host_refuses_an_unconfirmed_action",
      "host_refuses_a_forged_handle",
    ],
  });
  for (const c of cases) test(c.name, c.run, c.timeout);
});

// `tasks.export` holds the log's handle as a literal the tree offers: the case posts it with a token the host never issued.
describe("demo_log_refuses_a_forged_handle", () => {
  for (const c of hostSuite(options("log")).filter((c) => c.name === "host_refuses_a_forged_handle"))
    test(c.name, c.run, c.timeout);
});
