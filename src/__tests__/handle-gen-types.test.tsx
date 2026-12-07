/** @jsxImportSource @arnilo/liveframe/sdk */
import { expect, test } from "bun:test";
import { type Handle, handle, type Infer, obj } from "@arnilo/liveframe";
import type { WidgetProps } from "@arnilo/liveframe/sdk";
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

test("source_handle_is_typed_in_widget_data", () => {
  const result = obj({ rows: handle({ resource: "collection", of: "audit.rows" }) });
  type Data = { readonly audit: Infer<typeof result> };
  const widget = ({ data }: WidgetProps<unknown, unknown, Data>) => {
    const exact: Handle<"collection", "audit.rows"> = data.audit.rows;
    // @ts-expect-error: a source's handle names its resource
    const other: Handle<"collection", "other.rows"> = data.audit.rows;
    // @ts-expect-error: the token is not a string the widget can read rows from
    const text: string = data.audit.rows;
    void [exact, other, text];
    return <PagedRows label="Audit" rows={data.audit.rows} />;
  };
  expect(typeof widget).toBe("function");
});
