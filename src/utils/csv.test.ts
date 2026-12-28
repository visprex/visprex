import { describe, expect, test } from "vitest";
import { createColumnarAccumulator } from "./csv";

describe("createColumnarAccumulator", () => {
  test("accumulates multiple chunks directly into column-major arrays", () => {
    const acc = createColumnarAccumulator();
    acc.pushChunk([
      ["a", "b", "c"],
      [1, "x", 10],
      [2, "y", 20],
    ]);
    acc.pushChunk([
      [3, "z", 30],
    ]);

    expect(acc.finalize()).toEqual({
      keys: ["a", "b", "c"],
      matrix: [
        [1, 2, 3],
        ["x", "y", "z"],
        [10, 20, 30],
      ],
    });
  });

  test("normalizes empty, NA, and NaN values to 0 when enabled without altering headers", () => {
    const acc = createColumnarAccumulator({ replaceMissingWithZero: true });
    acc.pushChunk([
      ["NA", "score"],
      ["", "NA"],
      ["NaN", 42],
    ]);

    expect(acc.finalize()).toEqual({
      keys: ["NA", "score"],
      matrix: [
        [0, 0],
        [0, 42],
      ],
    });
  });

  test("handles empty chunks gracefully", () => {
    const acc = createColumnarAccumulator();
    acc.pushChunk([]);
    expect(acc.finalize()).toEqual({ keys: [], matrix: [] });
  });
});
