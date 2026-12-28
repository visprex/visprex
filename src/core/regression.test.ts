import { describe, it, expect } from "vitest";
import { DataType, Schema, Value } from "@/schema";
import {
  MAX_CATEGORICAL_LEVELS,
  buildDesignMatrix,
  encodeBinaryTarget,
  getCategoricalEligibility,
  getCategoricalLevels,
  getDefaultPositiveLevel,
  linearRegression,
  logisticRegression,
} from "./regression";

describe("linearRegression", () => {
  
  it("should return correct coefficients for a simple linear relation (single feature)", () => {
    const X = [[1, 2, 3, 4, 5]];
    const y = [2, 4, 6, 8, 10];
    const result = linearRegression(X, y);

    expect(result.coefficients[0]).toBeCloseTo(0, 5);
    expect(result.coefficients[1]).toBeCloseTo(2, 5);
  });

  it("should compute standard errors correctly", () => {
    const X = [[1, 2, 3, 4, 5]];
    const y = [2, 4, 6, 8, 10];

    const result = linearRegression(X, y);
    
    expect(result.standardErrors.length).toBe(2);
    expect(result.standardErrors[0]).toBeGreaterThanOrEqual(0);
    expect(result.standardErrors[1]).toBeGreaterThanOrEqual(0);
  });

  it("should compute confidence intervals correctly for 95% confidence level", () => {
    const X = [[1.2, 2.4, 3.3, 4.2, 5.2]];
    const y = [2, 4, 6, 8, 10];

    const result = linearRegression(X, y, 0.95);
    const [lowerCI, upperCI] = result.confidenceIntervals[1];

    expect(lowerCI).toBeLessThan(result.coefficients[1]);
    expect(upperCI).toBeGreaterThan(result.coefficients[1]);
  });

  it("should compute confidence intervals correctly for 99% confidence level", () => {
    const X = [[1.2, 2.4, 3.3, 4.2, 5.2]];
    const y = [2, 4, 6, 8, 10];

    const result = linearRegression(X, y, 0.99);
    const [lowerCI, upperCI] = result.confidenceIntervals[1];

    expect(lowerCI).toBeLessThan(result.coefficients[1]);
    expect(upperCI).toBeGreaterThan(result.coefficients[1]);
  });

  it("should compute different confidence intervals for different confidence levels", () => {
    const X = [[1.2, 2.4, 3.3, 4.2, 5.2]];
    const y = [2, 4, 6, 8, 10];

    const result95 = linearRegression(X, y, 0.95);
    const result99 = linearRegression(X, y, 0.99);

    expect(result99.confidenceIntervals[1][0]).toBeLessThan(result95.confidenceIntervals[1][0]);
    expect(result99.confidenceIntervals[1][1]).toBeGreaterThan(result95.confidenceIntervals[1][1]);
  });

  it("should compute correct Z-scores", () => {
    const X = [[1, 2, 3, 4, 5]];
    const y = [2, 4, 6, 8, 10];

    const result = linearRegression(X, y);
    
    expect(result.zScores.length).toBe(2);
    expect(result.zScores[0]).toBeDefined();
    expect(result.zScores[1]).toBeDefined();
  });

  it("should handle high-dimensional feature space", () => {
    const X = Array.from({ length: 10 }, (_, i) => Array.from({ length: 50 }, (_, j) => Math.random() * i + j));
    const y = Array.from({ length: 50 }, (_, i) => Math.random() * i * 10);

    const result = linearRegression(X, y);
    
    expect(result.coefficients.length).toBe(11);
    result.coefficients.forEach(coef => expect(coef).toBeDefined());
  });

  it("should work with negative and zero values", () => {
    const X = [[-5, -3, 0 ,3, 5]];
    const y = [-10, -6, 0, 6, 10];

    const result = linearRegression(X, y);

    expect(result.coefficients[0]).toBeCloseTo(0, 2);
    expect(result.coefficients[1]).toBeCloseTo(2, 2);
  });

  it("should compute exact OLS standard errors using n - p degrees of freedom", () => {
    // x = [1, 2, 3, 4], y = [1, 3, 2, 4]
    // slope = 0.8, intercept = 0.5, yHat = [1.3, 2.1, 2.9, 3.7], residuals = [-0.3, 0.9, -0.9, 0.3]
    // SSE = 1.8, df = 4 - 2 = 2, sigma^2 = 0.9
    // Sxx = 5, SE(slope) = sqrt(0.9 / 5) = sqrt(0.18)
    const X = [[1, 2, 3, 4]];
    const y = [1, 3, 2, 4];

    const result = linearRegression(X, y);
    expect(result.coefficients[0]).toBeCloseTo(0.5, 6);
    expect(result.coefficients[1]).toBeCloseTo(0.8, 6);
    expect(result.standardErrors[1]).toBeCloseTo(Math.sqrt(0.18), 6);
  });

  it("should throw when there are not enough observations for degrees of freedom", () => {
    const X = [[1, 2]];
    const y = [3, 5];
    expect(() => linearRegression(X, y)).toThrow("Not enough observations");
  });
});

describe("categorical encoding & buildDesignMatrix", () => {
  const schema: Schema[] = [
    {
      type: DataType.Number,
      rows: 9,
      index: 0,
      key: "x_num",
      range: { min: 1, max: 9 },
      mean: 5,
    },
    {
      type: DataType.Categorical,
      rows: 9,
      index: 1,
      key: "species",
      frequencies: { Adelie: 4, Gentoo: 3, Chinstrap: 2 },
    },
    {
      type: DataType.Number,
      rows: 9,
      index: 2,
      key: "y_num",
      range: { min: 10, max: 40 },
      mean: 20,
    },
  ];

  const matrix: Value[][] = [
    [1, 2, 3, 4, 1, 2, 3, 1, 2],
    ["Adelie", "Adelie", "Adelie", "Adelie", "Gentoo", "Gentoo", "Gentoo", "Chinstrap", "Chinstrap"],
    [10, 12, 14, 16, 20, 22, 24, 30, 32],
  ];

  it("sorts levels by frequency descending then alphabetically", () => {
    const levels = getCategoricalLevels(["B", "A", "B", "C", "A"]);
    expect(levels).toEqual([
      { level: "A", count: 2 },
      { level: "B", count: 2 },
      { level: "C", count: 1 },
    ]);
  });

  it("evaluates categorical eligibility and cardinality cap", () => {
    expect(getCategoricalEligibility(schema[0])).toEqual({ eligible: false, isBinary: false, levelCount: 0 });
    expect(getCategoricalEligibility(schema[1])).toEqual({ eligible: true, isBinary: false, levelCount: 3 });

    const binarySchema: Schema = {
      type: DataType.Categorical,
      rows: 4,
      index: 3,
      key: "survived",
      frequencies: { No: 3, Yes: 1 },
    };
    expect(getCategoricalEligibility(binarySchema)).toEqual({ eligible: true, isBinary: true, levelCount: 2 });

    const constantSchema: Schema = {
      type: DataType.Categorical,
      rows: 4,
      index: 4,
      key: "const_col",
      frequencies: { Only: 4 },
    };
    expect(getCategoricalEligibility(constantSchema).eligible).toBe(false);

    const highCardFreqs: Record<string, number> = {};
    for (let i = 0; i <= MAX_CATEGORICAL_LEVELS; i++) {
      highCardFreqs[`id_${i}`] = 1;
    }
    const highCardSchema: Schema = {
      type: DataType.Categorical,
      rows: MAX_CATEGORICAL_LEVELS + 1,
      index: 5,
      key: "user_id",
      frequencies: highCardFreqs,
    };
    expect(getCategoricalEligibility(highCardSchema).eligible).toBe(false);
  });

  it("dummy-encodes categorical predictors using most frequent level as default reference", () => {
    const design = buildDesignMatrix(matrix, schema, [0, 1]);
    expect(design.terms.map((t) => t.label)).toEqual(["x_num", "species[Chinstrap]", "species[Gentoo]"]);
    expect(design.references).toHaveLength(1);
    expect(design.references[0].referenceLevel).toBe("Adelie");

    // Exact data generating process: y = 8 + 2*x_num + 20*I(Chinstrap) + 10*I(Gentoo)
    const ols = linearRegression(design.X, matrix[2] as number[]);
    expect(ols.coefficients[0]).toBeCloseTo(8, 5);
    expect(ols.coefficients[1]).toBeCloseTo(2, 5);
    expect(ols.coefficients[2]).toBeCloseTo(20, 5);
    expect(ols.coefficients[3]).toBeCloseTo(10, 5);
    expect(ols.rSquared).toBeCloseTo(1, 6);
  });

  it("respects custom reference level override", () => {
    const design = buildDesignMatrix(matrix, schema, [1], { 1: "Gentoo" });
    expect(design.references[0].referenceLevel).toBe("Gentoo");
    expect(design.terms.map((t) => t.label)).toEqual(["species[Adelie]", "species[Chinstrap]"]);

    // Group means: Adelie = 13, Gentoo = 22 (baseline), Chinstrap = 31
    const ols = linearRegression(design.X, matrix[2] as number[]);
    expect(ols.coefficients[0]).toBeCloseTo(22, 5);
    expect(ols.coefficients[1]).toBeCloseTo(13 - 22, 5);
    expect(ols.coefficients[2]).toBeCloseTo(31 - 22, 5);
  });

  it("picks truthy default positive level and encodes binary target", () => {
    const levels = getCategoricalLevels(["No", "No", "No", "Yes", "Yes"]);
    expect(getDefaultPositiveLevel(levels)).toBe("Yes");
    expect(encodeBinaryTarget(["No", "Yes", "No"], "Yes")).toEqual([0, 1, 0]);
  });

  it("throws when categorical predictor exceeds max level limit", () => {
    const manyValues = Array.from({ length: MAX_CATEGORICAL_LEVELS + 1 }, (_, i) => `cat_${i}`);
    const freqs: Record<string, number> = {};
    manyValues.forEach((v) => { freqs[v] = 1; });
    const manySchema: Schema[] = [
      { type: DataType.Categorical, rows: manyValues.length, index: 0, key: "id", frequencies: freqs },
    ];
    expect(() => buildDesignMatrix([manyValues], manySchema, [0])).toThrow("unique levels");
  });
});

describe("logisticRegression", () => {
  it("matches exact closed-form MLE and Wald SE for a 2x2 contingency table", () => {
    // x = 0: 10 zeros, 5 ones  => p0 = 5/15 = 1/3 => log-odds = ln(0.5)
    // x = 1: 4 zeros, 16 ones  => p1 = 16/20 = 4/5 => log-odds = ln(4)
    // beta0 = ln(0.5), beta1 = ln(4) - ln(0.5) = ln(8), OR = 8
    // SE(beta0) = sqrt(1/10 + 1/5), SE(beta1) = sqrt(1/10 + 1/5 + 1/4 + 1/16)
    const x: number[] = [];
    const y: number[] = [];
    for (let i = 0; i < 10; i++) { x.push(0); y.push(0); }
    for (let i = 0; i < 5; i++)  { x.push(0); y.push(1); }
    for (let i = 0; i < 4; i++)  { x.push(1); y.push(0); }
    for (let i = 0; i < 16; i++) { x.push(1); y.push(1); }

    const res = logisticRegression([x], y);
    expect(res.coefficients[0]).toBeCloseTo(Math.log(0.5), 6);
    expect(res.coefficients[1]).toBeCloseTo(Math.log(8), 6);
    expect(res.oddsRatios[1]).toBeCloseTo(8, 5);
    expect(res.standardErrors[0]).toBeCloseTo(Math.sqrt(1 / 10 + 1 / 5), 6);
    expect(res.standardErrors[1]).toBeCloseTo(Math.sqrt(1 / 10 + 1 / 5 + 1 / 4 + 1 / 16), 6);
    expect(res.pseudoRSquared).toBeGreaterThan(0);
    expect(res.pseudoRSquared).toBeLessThan(1);
    expect(res.accuracy).toBeCloseTo((10 + 16) / 35, 6);
  });

  it("converges accurately on continuous + categorical dummy predictors", () => {
    // Non-separable synthetic dataset with continuous x1 and binary dummy x2
    const x1 = [-2.5, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, -2.0, -1.0, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5];
    const x2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1];
    const y  = [0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1];

    const res95 = logisticRegression([x1, x2], y, 0.95);
    const res99 = logisticRegression([x1, x2], y, 0.99);

    expect(res95.coefficients).toHaveLength(3);
    expect(res95.coefficients[1]).toBeGreaterThan(0);
    expect(res95.coefficients[2]).toBeGreaterThan(0);
    expect(res95.oddsRatios[1]).toBeCloseTo(Math.exp(res95.coefficients[1]), 6);
    expect(res99.confidenceIntervals[1][0]).toBeLessThan(res95.confidenceIntervals[1][0]);
    expect(res99.confidenceIntervals[1][1]).toBeGreaterThan(res95.confidenceIntervals[1][1]);
    expect(res95.pValues[1]).toBeGreaterThanOrEqual(0);
    expect(res95.pValues[1]).toBeLessThanOrEqual(1);
  });

  it("throws on single-class target", () => {
    expect(() => logisticRegression([[1, 2, 3, 4]], [1, 1, 1, 1])).toThrow("2 distinct classes");
  });

  it("throws on non-binary target values", () => {
    expect(() => logisticRegression([[1, 2, 3, 4]], [0, 1, 2, 0])).toThrow("binary values");
  });

  it("throws on complete separation", () => {
    // Perfect separation: y=0 for x<0, y=1 for x>0
    expect(() =>
      logisticRegression([[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]], [0, 0, 0, 0, 0, 1, 1, 1, 1, 1])
    ).toThrow(/separation|converge|singular/i);
  });
});
