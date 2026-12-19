interface LayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Native bounds are f32: allow their arithmetic precision, never a visible clipping margin. */
export function layoutContains(outer: LayoutBounds, inner: LayoutBounds): boolean {
  const edges = [
    outer.x,
    outer.y,
    outer.x + outer.width,
    outer.y + outer.height,
    inner.x,
    inner.y,
    inner.x + inner.width,
    inner.y + inner.height,
  ];
  if (
    !edges.every(Number.isFinite)
    || outer.width <= 0
    || outer.height <= 0
    || inner.width <= 0
    || inner.height <= 0
  ) {
    return false;
  }
  // Four f32 roundings cover local → parent → root coordinates and the intersection.
  const precision = Math.max(1, ...edges.map(Math.abs)) * 2 ** -21;
  return (
    inner.x >= outer.x - precision
    && inner.y >= outer.y - precision
    && inner.x + inner.width <= outer.x + outer.width + precision
    && inner.y + inner.height <= outer.y + outer.height + precision
  );
}
