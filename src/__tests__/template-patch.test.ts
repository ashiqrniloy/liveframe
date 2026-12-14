import { expect, test } from "bun:test";
import { patchTemplate, TEMPLATE_PATCH_LIMITS } from "../template/index.ts";

test("patch applies sequential edits to detached template and value copies", () => {
  const template = { root: { "a/b~1": [1, 2] } };
  const value = { label: "old" };
  const result = patchTemplate(template, [
    { op: "insert", pointer: "/root/a~1b~01/1", value },
    { op: "set", pointer: "/root/a~1b~01/1/label", value: "new" },
    { op: "remove", pointer: "/root/a~1b~01/0" },
    { op: "set", pointer: "/root/a~1b~01/1", value: null },
    { op: "insert", pointer: "/root/a~1b~01/-", value: 3 },
    { op: "set", pointer: "/components", value: {} },
    { op: "remove", pointer: "/components" },
  ]);
  expect<object>(result).toEqual({ ok: true, value: { root: { "a/b~1": [{ label: "new" }, null, 3] } } });
  expect(template.root["a/b~1"]).toEqual([1, 2]);
  expect(value.label).toBe("old");
});

test("patch_refuses_prototype_segments_and_unresolved_pointers", () => {
  const template = { root: [1] };
  for (const pointer of [
    "",
    "root",
    "/~",
    "/~2",
    "/__proto__/a",
    "/missing/constructor",
    "/prototype",
    "/root/01",
    "/root/-",
    "/root/0/x",
  ]) {
    expect(patchTemplate(template, [{ op: "remove", pointer }])).toMatchObject({
      errors: [{ kind: "invalid-prop", pointer: "/operations/0/pointer" }],
    });
  }
  for (const pointer of ["/missing/x", "/toString", "/root/1", "/root/3/x"]) {
    expect(
      patchTemplate(template, [
        { op: "insert", pointer: "/root/1", value: 1 },
        { op: "remove", pointer: "/root/0" },
        { op: "remove", pointer },
      ]),
    ).toMatchObject({ errors: [{ kind: "not-found", pointer: "/operations/2/pointer" }] });
  }
  expect(patchTemplate(template, [{ op: "set", pointer: "/root", value: NaN }])).toMatchObject({
    errors: [{ pointer: "/operations/0/value" }],
  });
  expect(patchTemplate(template, [])).toMatchObject({ errors: [{ kind: "invalid-document", pointer: "/operations" }] });
});

test("patch_over_the_operation_or_byte_bound_is_limit_exceeded_before_any_work", () => {
  const untouched = {
    get root() {
      throw new Error("read template");
    },
  };
  const op = { op: "set", pointer: "/root", value: "é" };
  const limit = { errors: [{ kind: "limit-exceeded", pointer: "/operations" }] };
  expect(patchTemplate(untouched, Array(65).fill(op), { maxOperations: 100 })).toMatchObject(limit);
  expect(patchTemplate(untouched, [{ ...op, value: "é".repeat(TEMPLATE_PATCH_LIMITS.bytes / 2) }])).toMatchObject(
    limit,
  );
  const bytes = JSON.stringify([op]).length;
  expect(patchTemplate(untouched, [op], { maxBytes: bytes })).toMatchObject(limit);
  expect(patchTemplate({}, [op], { maxBytes: bytes + 1 }).ok).toBe(true);
});
