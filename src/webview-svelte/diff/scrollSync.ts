export interface ScrollPort {
  scrollLeft: number;
}

/** Coordinate horizontal source panes without reflecting programmatic echoes. */
export function createScrollSync(): (
  source: ScrollPort,
  target: ScrollPort,
) => void {
  const expected = new WeakMap<ScrollPort, number>();
  return (source, target) => {
    const position = source.scrollLeft;
    const echo = expected.get(source);
    expected.delete(source);
    if (echo === position) return;
    if (target.scrollLeft === position) return;
    target.scrollLeft = position;
    // Read back the browser-clamped position, which may differ from the source.
    expected.set(target, target.scrollLeft);
  };
}
