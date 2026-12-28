import { describe, expect, test } from "vitest";
import { buildSpatialIndex, findPointAt } from "./spatialIndex";

describe("SpatialGridIndex", () => {
  test("finds points within radius and returns -1 outside radius", () => {
    const xs = new Float32Array([10, 50, 120]);
    const ys = new Float32Array([20, 60, 140]);
    const index = buildSpatialIndex(xs, ys, 200, 16);

    expect(findPointAt(index, 12, 23, 8)).toBe(0);
    expect(findPointAt(index, 50, 60, 8)).toBe(1);
    expect(findPointAt(index, 120, 148, 8)).toBe(2);
    expect(findPointAt(index, 120, 149, 8)).toBe(-1);
    expect(findPointAt(index, 0, 0, 8)).toBe(-1);
  });

  test("returns the highest index when multiple points overlap (matching SVG z-order)", () => {
    const xs = new Float32Array([100, 101, 102]);
    const ys = new Float32Array([100, 101, 100]);
    const index = buildSpatialIndex(xs, ys, 200, 16);

    expect(findPointAt(index, 100, 100, 8)).toBe(2);
  });

  test("handles points across cell boundaries and non-finite values", () => {
    const xs = new Float32Array([15, NaN, 17]);
    const ys = new Float32Array([15, 15, 16]);
    const index = buildSpatialIndex(xs, ys, 200, 16);

    expect(findPointAt(index, 16, 16, 8)).toBe(2);
    expect(findPointAt(index, 10, 15, 6)).toBe(0);
  });
});
