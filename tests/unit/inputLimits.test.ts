import { describe, expect, it } from "vitest";
import { validateJsonSize } from "../../src/shared/validation";

// Literal byte counts include JSON syntax and UTF-8 text.
describe("bounded JSON traversal", () => {
  it.each([
    ["x", 3],
    ["\u00e9", 4],
    ["\ud83d\ude00", 6],
    ["\n", 4],
    ["\ud800", 8],
    [[true, false, null], 17],
    [{ a: 0, b: "x" }, 15],
  ] as const)(
    "accepts exactly the serialized byte boundary",
    (value, bytes) => {
      expect(validateJsonSize(value, bytes).ok).toBe(true);
      expect(validateJsonSize(value, bytes - 1)).toMatchObject({
        ok: false,
        error: { code: "sizeLimit" },
      });
    },
  );
  it("rejects cycles and excessive nesting and accepts repeated non-cyclic references", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(validateJsonSize(cycle, 10000)).toMatchObject({
      ok: false,
      error: { code: "invalidInput" },
    });
    let nested: unknown = null;
    for (let i = 0; i < 66; i++) nested = { nested };
    expect(validateJsonSize(nested, 10000).ok).toBe(false);
    const shared = { a: "value" };
    expect(validateJsonSize([shared, shared], 10000).ok).toBe(true);
  });
  it.each([
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1n,
    () => {},
    Symbol("value"),
    new Date(),
  ])("rejects non-JSON values", (value) => {
    expect(validateJsonSize({ value }, 10000)).toMatchObject({
      ok: false,
      error: { code: "invalidInput" },
    });
  });
  it("rejects getters and toJSON hooks without invoking them", () => {
    let invoked = false;
    const getter = Object.defineProperty({}, "value", {
      enumerable: true,
      get: () => {
        invoked = true;
        throw new Error("must not run");
      },
    });
    const custom = {
      toJSON: () => {
        invoked = true;
        throw new Error("must not run");
      },
    };
    expect(validateJsonSize(getter, 10000).ok).toBe(false);
    expect(validateJsonSize(custom, 10000).ok).toBe(false);
    expect(invoked).toBe(false);
  });
});

it("enforces decoded and serialized budgets independently", () => {
  const value = "\u0000".repeat(4);
  expect(validateJsonSize(value, 6, 26).ok).toBe(true);
  expect(validateJsonSize(value, 5, 26)).toMatchObject({
    ok: false,
    error: { code: "sizeLimit" },
  });
  expect(validateJsonSize(value, 6, 25)).toMatchObject({
    ok: false,
    error: { code: "sizeLimit" },
  });
});
