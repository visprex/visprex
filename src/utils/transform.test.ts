import { describe, expect, test } from "vitest";
import {
  applyTransform,
  computeTransformedDomain,
  TransformType,
  validateTransform,
} from "./transform";
import { convertNumberNotation } from "./notation";

describe("transform helpers", () => {
  test("applies Log10 and Log10Plus1 distinctly and accurately", () => {
    expect(applyTransform([1, 10, 100], TransformType.Log10)).toEqual([0, 1, 2]);
    expect(applyTransform([0, 9, 99], TransformType.Log10Plus1)).toEqual([0, 1, 2]);
  });

  test("validates transform lower bounds", () => {
    expect(validateTransform(TransformType.Log10, 0)).not.toBeNull();
    expect(validateTransform(TransformType.Log10, 0.1)).toBeNull();
    expect(validateTransform(TransformType.Log10Plus1, -1)).not.toBeNull();
    expect(validateTransform(TransformType.Log10Plus1, 0)).toBeNull();
    expect(validateTransform(TransformType.Ln, 0)).not.toBeNull();
    expect(validateTransform(TransformType.LnPlus1, -1)).not.toBeNull();
    expect(validateTransform(TransformType.Squared, -100)).toBeNull();
  });

  test("computes squared domain accurately for negative, straddling, and positive ranges", () => {
    expect(computeTransformedDomain(-10, 5, TransformType.Squared)).toEqual([0, 100]);
    expect(computeTransformedDomain(-10, -2, TransformType.Squared)).toEqual([4, 100]);
    expect(computeTransformedDomain(2, 5, TransformType.Squared)).toEqual([4, 25]);
  });

  test("computes log domains accurately", () => {
    expect(computeTransformedDomain(1, 100, TransformType.Log10)).toEqual([0, 2]);
    expect(computeTransformedDomain(0, 99, TransformType.Log10Plus1)).toEqual([0, 2]);
  });
});

describe("convertNumberNotation", () => {
  test("formats both positive and negative numbers with unit suffixes", () => {
    expect(convertNumberNotation(500)).toBe("500");
    expect(convertNumberNotation(-500)).toBe("-500");
    expect(convertNumberNotation(50000)).toBe("50.0K");
    expect(convertNumberNotation(-50000)).toBe("-50.0K");
    expect(convertNumberNotation(-2500000)).toBe("-2.5M");
  });
});
