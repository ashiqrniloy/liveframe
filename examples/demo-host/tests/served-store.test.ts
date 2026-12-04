import { afterAll, describe, test } from "bun:test";
import { join } from "node:path";
import { servedSuite } from "@arnilo/liveframe/conformance";
import { fileServedStore } from "../served-store.ts";
import { cleanup, tempDir } from "./host.ts";

const dirs: string[] = [];
afterAll(() => Promise.all(dirs.map(cleanup)));

describe("demo_served_store_passes_served_suite", () => {
  const cases = servedSuite({
    async create() {
      const dir = await tempDir();
      dirs.push(dir);
      return fileServedStore(join(dir, "served"));
    },
  });
  for (const c of cases) test(c.name, () => c.run());
});
