import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";
import { capabilities, catalog, startApp } from "./mcp-guide-host.ts";

const config: AuthoringConfig = {
  catalog,
  capabilities,
  // An isolated runner: draft code gets no host API. Use the same runner in production.
  runner: await quickjsRunner(),
  // Your app's own <Preview> page, bound to the server's session. The library ships no page.
  async preview(binding) {
    const app = await startApp(binding);
    return { url: app.url, close: () => app.stop() };
  },
};

export default config;
