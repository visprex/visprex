import { inverse } from "../matrix";
import {
  ConfidenceLevel,
  computeConfidenceIntervals,
  computeTwoSidedPValues,
  computeZScores,
  predictLinear,
} from "./stats";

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
 * Performs Ordinary Least Squares (OLS) Linear Regression.
 */
export function linearRegression(
  X: number[][],
  y: number[],
  confidenceLevel: ConfidenceLevel = 0.95,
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

  const predictions = predictLinear(X, coefficients, addIntercept);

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
  const pValues = computeTwoSidedPValues(zScores);
  const rSquared = 1 - SSE / SST;

  return {
    coefficients,
    standardErrors,
    confidenceIntervals,
    zScores,
    pValues,
    rSquared,
  };
}
