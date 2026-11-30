import { expect, it } from "vitest";
import {
  createScrollSync,
  type ScrollPort,
} from "../../../../src/webview-svelte/diff/scrollSync";
function port(max: number): ScrollPort {
  let left = 0;
  return {
    get scrollLeft() {
      return left;
    },
    set scrollLeft(value: number) {
      left = Math.max(0, Math.min(max, value));
    },
  };
}
it.each([0, 100])(
  "does not snap the long source back after a target clamps at %i",
  (max) => {
    const sync = createScrollSync();
    const old = port(1000);
    const next = port(max);
    old.scrollLeft = 500;
    expect(() => sync(old, next)).not.toThrow();
    expect(next.scrollLeft).toBe(max);
    sync(next, old);
    expect(old.scrollLeft).toBe(500);
  },
);
it("allows independent reverse input after a clamped programmatic echo", () => {
  const sync = createScrollSync();
  const old = port(1000);
  const next = port(100);
  old.scrollLeft = 500;
  expect(() => sync(old, next)).not.toThrow();
  sync(next, old);
  next.scrollLeft = 40;
  sync(next, old);
  expect(old.scrollLeft).toBe(40);
  sync(old, next);
  expect(next.scrollLeft).toBe(40);
});
it("allows independent reverse input before an older expected echo", () => {
  const sync = createScrollSync();
  const old = port(1000);
  const next = port(100);
  old.scrollLeft = 500;
  expect(() => sync(old, next)).not.toThrow();
  next.scrollLeft = 30;
  sync(next, old);
  expect(old.scrollLeft).toBe(30);
});
it("isolates separate file pane pairs", () => {
  const first = createScrollSync();
  const second = createScrollSync();
  const a = port(1000);
  const b = port(100);
  const c = port(1000);
  const d = port(100);
  a.scrollLeft = 500;
  first(a, b);
  c.scrollLeft = 80;
  second(c, d);
  first(b, a);
  expect(a.scrollLeft).toBe(500);
  expect(d.scrollLeft).toBe(80);
});
