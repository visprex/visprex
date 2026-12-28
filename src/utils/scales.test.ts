import { describe, expect, test } from "vitest";
import {
  computeHistogramBins,
  createBandScale,
  createLinearScale,
  generateMonotoneXPath,
  generateTimeTicks,
  interpolateCorrelationColor,
} from "./scales";

describe("scales and chart helpers", () => {
  test("createLinearScale maps, inverts, generates ticks, and nices domain", () => {
    const scale = createLinearScale([0, 100], [0, 500]);
    expect(scale(0)).toBe(0);
    expect(scale(50)).toBe(250);
    expect(scale(100)).toBe(500);
    expect(scale.invert(250)).toBe(50);

    const ticks = scale.ticks(5);
    expect(ticks).toEqual([0, 20, 40, 60, 80, 100]);

    const niceScale = createLinearScale([0.3, 97.2], [0, 100]).nice(5);
    expect(niceScale.domain()).toEqual([0, 100]);
  });

  test("createBandScale distributes categories evenly with padding", () => {
    const band = createBandScale(["A", "B", "C"], [0, 300], 0.2);
    expect(band("A")).toBeDefined();
    expect(band("B")!).toBeGreaterThan(band("A")!);
    expect(band("C")!).toBeGreaterThan(band("B")!);
    expect(band("Z")).toBeUndefined();
    expect(band.bandwidth()).toBeGreaterThan(0);
  });

  test("interpolateCorrelationColor maps -1, 0, 1 accurately", () => {
    expect(interpolateCorrelationColor(-1)).toBe("rgb(178, 34, 34)");
    expect(interpolateCorrelationColor(0)).toBe("rgb(255, 255, 255)");
    expect(interpolateCorrelationColor(1)).toBe("rgb(0, 0, 128)");
  });

  test("computeHistogramBins counts values accurately across thresholds", () => {
    const bins = computeHistogramBins([1, 2, 5, 8, 9, 10], [0, 10], [5]);
    expect(bins).toEqual([
      { x0: 0, x1: 5, length: 2 },
      { x0: 5, x1: 10, length: 4 },
    ]);
  });

  test("generateMonotoneXPath produces valid SVG path commands", () => {
    expect(generateMonotoneXPath([])).toBe("");
    expect(generateMonotoneXPath([{ x: 0, y: 10 }])).toBe("M0,10");
    const path = generateMonotoneXPath([
      { x: 0, y: 0 },
      { x: 10, y: 20 },
      { x: 20, y: 10 },
    ]);
    expect(path.startsWith("M0,0C")).toBe(true);
    expect(path.endsWith(",20,10")).toBe(true);
  });

  test("generateTimeTicks produces ordered ticks within bounds", () => {
    const min = new Date(2020, 0, 1).getTime();
    const max = new Date(2024, 0, 1).getTime();
    const ticks = generateTimeTicks(min, max, 5);
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) {
      expect(tick.time).toBeGreaterThanOrEqual(min);
      expect(tick.time).toBeLessThanOrEqual(max);
      expect(tick.label.length).toBeGreaterThan(0);
    }
  });
});
