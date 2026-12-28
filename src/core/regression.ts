import { inverse } from "./matrix";

export type LinearRegressionResult = {
  coefficients: number[];
  standardErrors: number[];
  confidenceIntervals: number[][];
  zScores: number[];
  pValues: number[];
  rSquared: number;
};

/**
 * Computes X^T X and X^T y directly from column-major feature arrays without transposing.
 */
function computeNormalEquations(
  X: number[][],
  y: number[],
  addIntercept: boolean
): { XtX: number[][]; XtY: number[]; n: number; p: number } {
  const numFeatures = X.length;
  const n = X[0].length;
  const offset = addIntercept ? 1 : 0;
  const p = numFeatures + offset;

  const XtX: number[][] = new Array(p);
  for (let i = 0; i < p; i++) {
    XtX[i] = new Array<number>(p).fill(0);
  }
  const XtY = new Array<number>(p).fill(0);

  if (addIntercept) {
    XtX[0][0] = n;
    let sumY = 0;
    for (let r = 0; r < n; r++) {
      sumY += y[r];
    }
    XtY[0] = sumY;

    for (let f = 0; f < numFeatures; f++) {
      const col = X[f];
      let sumX = 0;
      for (let r = 0; r < n; r++) {
        sumX += col[r];
      }
      XtX[0][f + 1] = sumX;
      XtX[f + 1][0] = sumX;
    }
  }

  for (let i = 0; i < numFeatures; i++) {
    const colI = X[i];
    const rowIdx = i + offset;

    let dotY = 0;
    let dotSelf = 0;
    for (let r = 0; r < n; r++) {
      const xi = colI[r];
      dotY += xi * y[r];
      dotSelf += xi * xi;
    }
    XtY[rowIdx] = dotY;
    XtX[rowIdx][rowIdx] = dotSelf;

    for (let j = i + 1; j < numFeatures; j++) {
      const colJ = X[j];
      let dot = 0;
      for (let r = 0; r < n; r++) {
        dot += colI[r] * colJ[r];
      }
      const colIdx = j + offset;
      XtX[rowIdx][colIdx] = dot;
      XtX[colIdx][rowIdx] = dot;
    }
  }

  return { XtX, XtY, n, p };
}

/**
 * Generates predictions directly from column-major features and coefficients.
 */
function predict(X: number[][], coefficients: number[], addIntercept: boolean): Float64Array {
  const n = X[0].length;
  const numFeatures = X.length;
  const offset = addIntercept ? 1 : 0;
  const preds = new Float64Array(n);

  if (addIntercept) {
    preds.fill(coefficients[0]);
  }

  for (let f = 0; f < numFeatures; f++) {
    const col = X[f];
    const b = coefficients[f + offset];
    for (let r = 0; r < n; r++) {
      preds[r] += b * col[r];
    }
  }

  return preds;
}

/**
 * Computes confidence intervals for each coefficient.
 * 
 * @param {number[]} coefficients - Model coefficients.
 * @param {number[]} standardErrors - Standard errors.
 * @param {number} confidenceLevel - Desired confidence level (e.g., 0.95).
 * @returns {number[][]} - Confidence intervals as [lower, upper] pairs.
 */
function computeConfidenceIntervals(coefficients: number[], standardErrors: number[], confidenceLevel: number): number[][] {
  const zCriticalValues: Record<number, number> = {
    0.90: 1.645,
    0.95: 1.96,
    0.99: 2.576
  };
  const z = zCriticalValues[confidenceLevel];
  return coefficients.map((b, i) => [b - z * standardErrors[i], b + z * standardErrors[i]]);
}

/**
 * Calculates Z-scores for the coefficients.
 * 
 * @param {number[]} coefficients - Model coefficients.
 * @param {number[]} standardErrors - Standard errors.
 * @returns {number[]} - Z-scores.
 */
function computeZScores(coefficients: number[], standardErrors: number[]): number[] {
  return coefficients.map((b, i) => b / standardErrors[i]);
}

/**
 * Computes the cumulative distribution function (CDF) of the standard normal distribution.
 * Polynomial approximation by Abramowitz & Stegun.
 * 
 * @param {number} z - The z-score (standard normal deviate).
 * @returns {number} - The cumulative probability up to z (i.e., P(Z ≤ z)).
 *
 * @example
 * normalCDF(1.96); // ≈ 0.975
 * normalCDF(-1.96); // ≈ 0.025
 */
function normalCDF(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const prob = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - prob : prob;
}

/**
 * Performs Ordinary Least Squares (OLS) Linear Regression.
 * 
 * @param {number[][]} X - Independent variable(s) matrix (features).
 * @param {number[]} y - Dependent variable (target vector).
 * @param {0.90 | 0.95 | 0.99} [confidenceLevel=0.95] - Confidence level for confidence intervals.
 * @param {boolean} [addIntercept=true] - Whether to include an intercept.
 * @returns {LinearRegressionResult} - Regression result including coefficients, SEs, CIs, Z-scores, and R².
 */
export function linearRegression(
  X: number[][],
  y: number[],
  confidenceLevel: 0.90 | 0.95 | 0.99 = 0.95,
  addIntercept: boolean = true
): LinearRegressionResult {
  const { XtX, XtY, n, p } = computeNormalEquations(X, y, addIntercept);
  const XtXInv = inverse(XtX);
  if (!XtXInv) throw new Error("Matrix inversion failed.");

  const coefficients = new Array<number>(p);
  for (let i = 0; i < p; i++) {
    const row = XtXInv[i];
    let sum = 0;
    for (let j = 0; j < p; j++) {
      sum += row[j] * XtY[j];
    }
    coefficients[i] = sum;
  }

  const predictions = predict(X, coefficients, addIntercept);

  let sumY = 0;
  let SSE = 0;
  for (let r = 0; r < n; r++) {
    const yi = y[r];
    sumY += yi;
    const err = yi - predictions[r];
    SSE += err * err;
  }

  const meanY = sumY / n;
  let SST = 0;
  for (let r = 0; r < n; r++) {
    const diff = y[r] - meanY;
    SST += diff * diff;
  }

  const df = n - p;
  if (df <= 0) {
    throw new Error("Not enough observations to estimate regression standard errors.");
  }
  const sigmaSquared = SSE / df;
  const standardErrors = new Array<number>(p);
  for (let i = 0; i < p; i++) {
    standardErrors[i] = Math.sqrt(XtXInv[i][i] * sigmaSquared);
  }

  const confidenceIntervals = computeConfidenceIntervals(coefficients, standardErrors, confidenceLevel);
  const zScores = computeZScores(coefficients, standardErrors);
  const pValues = zScores.map(z => 2 * (1 - normalCDF(Math.abs(z))));
  const rSquared = 1 - (SSE / SST);

  return {
    coefficients,
    standardErrors,
    confidenceIntervals,
    zScores,
    pValues,
    rSquared
  };
}
