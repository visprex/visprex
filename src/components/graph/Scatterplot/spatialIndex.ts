export type SpatialIndex = {
  xs: Float32Array;
  ys: Float32Array;
  cellSize: number;
  stride: number;
  buckets: Map<number, number[]>;
};

export function buildSpatialIndex(
  xs: Float32Array,
  ys: Float32Array,
  width: number,
  cellSize: number = 16
): SpatialIndex {
  const safeCellSize = Math.max(1, cellSize);
  const stride = Math.max(1, Math.ceil(width / safeCellSize) + 2);
  const buckets = new Map<number, number[]>();
  const len = xs.length;

  for (let i = 0; i < len; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const cx = Math.floor(x / safeCellSize);
    const cy = Math.floor(y / safeCellSize);
    const key = cy * stride + cx;

    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = [i];
      buckets.set(key, bucket);
    } else {
      bucket.push(i);
    }
  }

  return {
    xs,
    ys,
    cellSize: safeCellSize,
    stride,
    buckets,
  };
}

/**
 * Returns the highest-index point within `radius` pixels of (mx, my) to match SVG z-order,
 * or -1 if no point is hit.
 */
export function findPointAt(
  index: SpatialIndex,
  mx: number,
  my: number,
  radius: number
): number {
  const { xs, ys, cellSize, stride, buckets } = index;
  const rSq = radius * radius;
  const minCx = Math.floor((mx - radius) / cellSize);
  const maxCx = Math.floor((mx + radius) / cellSize);
  const minCy = Math.floor((my - radius) / cellSize);
  const maxCy = Math.floor((my + radius) / cellSize);

  let bestIdx = -1;

  for (let cy = minCy; cy <= maxCy; cy++) {
    const rowKeyOffset = cy * stride;
    for (let cx = minCx; cx <= maxCx; cx++) {
      const bucket = buckets.get(rowKeyOffset + cx);
      if (bucket === undefined) continue;

      for (let i = bucket.length - 1; i >= 0; i--) {
        const idx = bucket[i];
        if (idx <= bestIdx) break;
        const dx = xs[idx] - mx;
        const dy = ys[idx] - my;
        if (dx * dx + dy * dy <= rSq) {
          bestIdx = idx;
          break;
        }
      }
    }
  }

  return bestIdx;
}
