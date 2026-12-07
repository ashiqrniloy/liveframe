/** @jsxImportSource @arnilo/liveframe/sdk */
import { expect, test } from "bun:test";
import type { Handle } from "@arnilo/liveframe";
import { PagedRows } from "./fixtures/widgets/handle.gen.ts";

test("wrong_handle_fails_to_compile", () => {
  const rows = { $handle: "t", of: "audit.rows" } as Handle<"collection", "audit.rows">;
  const file = { $handle: "t", of: "documents.upload" } as Handle<"file", "documents.upload">;
  const valid = <PagedRows label="Audit" rows={rows} />;
  // @ts-expect-error: a file handle does not fit a collection prop
  const wrong = <PagedRows label="Audit" rows={file} />;
  // @ts-expect-error: a string is not a handle
  const text = <PagedRows label="Audit" rows="audit.rows" />;
  expect([valid, wrong, text]).toHaveLength(3);
});
