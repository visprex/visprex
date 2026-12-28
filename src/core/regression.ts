import {
  CategoricalEligibility,
  DataType,
  MAX_CATEGORICAL_LEVELS,
  Schema,
  Value,
  getCategoricalEligibility,
} from "@/schema";
import { inverse } from "./matrix";

export { MAX_CATEGORICAL_LEVELS, getCategoricalEligibility };
export type { CategoricalEligibility };

export type LinearRegressionResult = {
  coefficients: number[];
  standardErrors: number[];
  confidenceIntervals: number[][];
  zScores: number[];
  pValues: number[];
  rSquared: number;
};

export type LogisticRegressionResult = {
  coefficients: number[];
  standardErrors: number[];
  confidenceIntervals: number[][];
  zScores: number[];
  pValues: number[];
  oddsRatios: number[];
  pseudoRSquared: number;
  logLikelihood: number;
  nullLogLikelihood: number;
  accuracy: number;
  iterations: number;
};

export type CategoricalLevelCount = {
  level: string;
  count: number;
};

export type EncodedTerm = {
  label: string;
  sourceKey: string;
  level?: string;
};

export type CategoricalReferenceInfo = {
  columnIdx: number;
  key: string;
  referenceLevel: string;
  levels: CategoricalLevelCount[];
};

export type DesignMatrixResult = {
  X: number[][];
  terms: EncodedTerm[];
  references: CategoricalReferenceInfo[];
};

/**
 * Returns unique categorical levels and their counts sorted by frequency descending,
 * breaking ties alphabetically for deterministic reference selection.
 */
export function getCategoricalLevels(column: Value[]): CategoricalLevelCount[] {
  const counts = new Map<string, number>();
  for (let r = 0; r < column.length; r++) {
    const key = String(column[r]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.level.localeCompare(b.level)));
}

const TRUTHY_LABELS = new Set(["yes", "true", "1", "positive", "survived", "y", "t"]);

/**
 * Picks a sensible default positive class (Y = 1) for a binary categorical target.
 * Prefers common truthy labels if one matches; otherwise picks the minority/second level.
 */
export function getDefaultPositiveLevel(levels: CategoricalLevelCount[]): string {
  if (levels.length === 0) return "";
  if (levels.length === 1) return levels[0].level;
  const truthy = levels.find((item) => TRUTHY_LABELS.has(item.level.trim().toLowerCase()));
  if (truthy) return truthy.level;
  return levels[1].level;
}

/**
 * Encodes a binary categorical column into a 0/1 target vector where `positiveLevel` maps to 1.
 */
export function encodeBinaryTarget(column: Value[], positiveLevel: string): number[] {
  const n = column.length;
  const y = new Array<number>(n);
  for (let r = 0; r < n; r++) {
    y[r] = String(column[r]) === positiveLevel ? 1 : 0;
  }
  return y;
}

/**
 * Builds a numeric column-major design matrix from selected numerical and categorical columns.
 * Categorical predictors are dummy-encoded with one dropped reference level (default: most frequent)
 * to avoid multicollinearity with the intercept.
 */
export function buildDesignMatrix(
  matrix: Value[][],
  schema: Schema[],
  xIdxs: number[],
  referenceOverrides: Record<number, string> = {},
  maxCategoricalLevels: number = MAX_CATEGORICAL_LEVELS
): DesignMatrixResult {
  const X: number[][] = [];
  const terms: EncodedTerm[] = [];
  const references: CategoricalReferenceInfo[] = [];

  for (let k = 0; k < xIdxs.length; k++) {
    const colIdx = xIdxs[k];
    const colSchema = schema[colIdx];
    const rawCol = matrix[colIdx];
    if (!colSchema || !rawCol) continue;

    if (colSchema.type === DataType.Number) {
      X.push(rawCol as number[]);
      terms.push({ label: colSchema.key, sourceKey: colSchema.key });
      continue;
    }

    if (colSchema.type === DataType.Categorical) {
      const levels = getCategoricalLevels(rawCol);
      if (levels.length < 2) {
        throw new Error(`Categorical predictor "${colSchema.key}" has fewer than 2 unique levels.`);
      }
      if (levels.length > maxCategoricalLevels) {
        throw new Error(
          `Categorical predictor "${colSchema.key}" has ${levels.length} unique levels (limit: ${maxCategoricalLevels}).`
        );
      }

      const override = referenceOverrides[colIdx];
      const hasOverride = override !== undefined && levels.some((l) => l.level === override);
      const referenceLevel = hasOverride ? override : levels[0].level;

      references.push({
        columnIdx: colIdx,
        key: colSchema.key,
        referenceLevel,
        levels,
      });

      const dummyLevels = levels
        .filter((l) => l.level !== referenceLevel)
        .map((l) => l.level)
        .sort((a, b) => a.localeCompare(b));

      const n = rawCol.length;
      const levelToDummyIdx = new Map<string, number>();
      const dummyCols: number[][] = new Array(dummyLevels.length);
      for (let d = 0; d < dummyLevels.length; d++) {
        levelToDummyIdx.set(dummyLevels[d], d);
        dummyCols[d] = new Array<number>(n).fill(0);
      }

      for (let r = 0; r < n; r++) {
        const dummyIdx = levelToDummyIdx.get(String(rawCol[r]));
        if (dummyIdx !== undefined) {
          dummyCols[dummyIdx][r] = 1;
        }
      }

      for (let d = 0; d < dummyLevels.length; d++) {
        X.push(dummyCols[d]);
        terms.push({
          label: `${colSchema.key}[${dummyLevels[d]}]`,
          sourceKey: colSchema.key,
          level: dummyLevels[d],
        });
      }
      continue;
    }

    throw new Error(`Unsupported predictor type "${colSchema.type}" for column "${colSchema.key}".`);
  }

  return { X, terms, references };
}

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
 * Generates linear predictor values directly from column-major features and coefficients.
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

function sigmoid(eta: number): number {
  if (eta >= 0) {
    return 1 / (1 + Math.exp(-eta));
  }
  const e = Math.exp(eta);
  return e / (1 + e);
}

function log1pExp(eta: number): number {
  return eta > 0 ? eta + Math.log1p(Math.exp(-eta)) : Math.log1p(Math.exp(eta));
}

function computeLogLikelihood(eta: Float64Array, y: number[]): number {
  let ll = 0;
  for (let r = 0; r < y.length; r++) {
    ll += y[r] * eta[r] - log1pExp(eta[r]);
  }
  return ll;
}

function computeWeightedInfoAndGradient(
  X: number[][],
  y: number[],
  probs: Float64Array,
  weights: Float64Array,
  addIntercept: boolean
): { H: number[][]; g: number[] } {
  const numFeatures = X.length;
  const n = y.length;
  const offset = addIntercept ? 1 : 0;
  const p = numFeatures + offset;

  const H: number[][] = new Array(p);
  for (let i = 0; i < p; i++) {
    H[i] = new Array<number>(p).fill(0);
  }
  const g = new Array<number>(p).fill(0);

  if (addIntercept) {
    let sumW = 0;
    let sumResidual = 0;
    for (let r = 0; r < n; r++) {
      sumW += weights[r];
      sumResidual += y[r] - probs[r];
    }
    H[0][0] = sumW;
    g[0] = sumResidual;

    for (let f = 0; f < numFeatures; f++) {
      const col = X[f];
      let sumWX = 0;
      for (let r = 0; r < n; r++) {
        sumWX += weights[r] * col[r];
      }
      H[0][f + 1] = sumWX;
      H[f + 1][0] = sumWX;
    }
  }

  for (let i = 0; i < numFeatures; i++) {
    const colI = X[i];
    const rowIdx = i + offset;

    let gradI = 0;
    let diag = 0;
    for (let r = 0; r < n; r++) {
      const xi = colI[r];
      gradI += xi * (y[r] - probs[r]);
      diag += weights[r] * xi * xi;
    }
    g[rowIdx] = gradI;
    H[rowIdx][rowIdx] = diag;

    for (let j = i + 1; j < numFeatures; j++) {
      const colJ = X[j];
      let sumWXY = 0;
      for (let r = 0; r < n; r++) {
        sumWXY += weights[r] * colI[r] * colJ[r];
      }
      const colIdx = j + offset;
      H[rowIdx][colIdx] = sumWXY;
      H[colIdx][rowIdx] = sumWXY;
    }
  }

  return { H, g };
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

/**
 * Performs Binary Logistic Regression via Iteratively Reweighted Least Squares (IRLS / Newton-Raphson)
 * with backtracking line search for numerical stability.
 *
 * @param {number[][]} X - Column-major independent variable(s) matrix.
 * @param {number[]} y - Binary dependent variable vector containing 0s and 1s.
 * @param {0.90 | 0.95 | 0.99} [confidenceLevel=0.95] - Confidence level for Wald confidence intervals.
 * @param {boolean} [addIntercept=true] - Whether to include an intercept.
 * @returns {LogisticRegressionResult} - MLE coefficients, Wald SEs/CIs/Z-scores/p-values, odds ratios, and McFadden's pseudo-R².
 */
export function logisticRegression(
  X: number[][],
  y: number[],
  confidenceLevel: 0.90 | 0.95 | 0.99 = 0.95,
  addIntercept: boolean = true
): LogisticRegressionResult {
  if (X.length === 0 || y.length === 0) {
    throw new Error("At least one predictor and one observation are required.");
  }
  const n = X[0].length;
  if (y.length !== n) {
    throw new Error("Feature matrix and target vector must have the same number of observations.");
  }

  let sumY = 0;
  for (let r = 0; r < n; r++) {
    const yi = y[r];
    if (yi !== 0 && yi !== 1) {
      throw new Error("Logistic regression target must only contain binary values (0 or 1).");
    }
    sumY += yi;
  }
  if (sumY === 0 || sumY === n) {
    throw new Error("Target variable must have 2 distinct classes.");
  }

  const offset = addIntercept ? 1 : 0;
  const p = X.length + offset;
  if (n <= p) {
    throw new Error("Not enough observations to estimate regression standard errors.");
  }

  const pBar = sumY / n;
  const nullLogLikelihood = sumY * Math.log(pBar) + (n - sumY) * Math.log(1 - pBar);

  let beta = new Array<number>(p).fill(0);
  if (addIntercept) {
    beta[0] = Math.log(pBar / (1 - pBar));
  }

  const maxIter = 50;
  const tol = 1e-8;
  const probs = new Float64Array(n);
  const weights = new Float64Array(n);

  let eta = predict(X, beta, addIntercept);
  let ll = computeLogLikelihood(eta, y);
  let converged = false;
  let iterations = 0;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;
    for (let r = 0; r < n; r++) {
      const pr = sigmoid(eta[r]);
      probs[r] = pr;
      weights[r] = Math.max(pr * (1 - pr), 1e-12);
    }

    const { H, g } = computeWeightedInfoAndGradient(X, y, probs, weights, addIntercept);

    let HInv: number[][] | null;
    try {
      HInv = inverse(H);
    } catch {
      throw new Error(
        "Matrix inversion failed (predictors may be collinear or data may have complete separation)."
      );
    }
    if (!HInv) {
      throw new Error(
        "Matrix inversion failed (predictors may be collinear or data may have complete separation)."
      );
    }

    const delta = new Array<number>(p);
    let maxStep = 0;
    for (let i = 0; i < p; i++) {
      const row = HInv[i];
      let sum = 0;
      for (let j = 0; j < p; j++) {
        sum += row[j] * g[j];
      }
      if (!Number.isFinite(sum)) {
        throw new Error(
          "Logistic regression failed to converge (data may exhibit complete separation)."
        );
      }
      delta[i] = sum;
      const absVal = Math.abs(sum);
      if (absVal > maxStep) maxStep = absVal;
    }

    // Backtracking line search to guarantee non-decreasing log-likelihood
    let step = 1;
    let nextBeta = beta;
    let nextEta = eta;
    let nextLL = ll;
    while (step >= 1e-6) {
      const candidate = new Array<number>(p);
      for (let i = 0; i < p; i++) {
        candidate[i] = beta[i] + step * delta[i];
      }
      const candEta = predict(X, candidate, addIntercept);
      const candLL = computeLogLikelihood(candEta, y);
      if (Number.isFinite(candLL) && candLL >= ll - 1e-12) {
        nextBeta = candidate;
        nextEta = candEta;
        nextLL = candLL;
        break;
      }
      step *= 0.5;
    }

    beta = nextBeta;
    eta = nextEta;
    ll = nextLL;

    let maxAbsBeta = 0;
    for (let i = 0; i < p; i++) {
      const absB = Math.abs(beta[i]);
      if (absB > maxAbsBeta) maxAbsBeta = absB;
    }
    if (maxAbsBeta > 35) {
      throw new Error(
        "Logistic regression failed to converge (data may exhibit complete or quasi-complete separation)."
      );
    }

    if (step * maxStep < tol) {
      converged = true;
      break;
    }
  }

  if (!converged) {
    throw new Error(
      "Logistic regression did not converge within 50 iterations (data may exhibit complete separation)."
    );
  }

  let correct = 0;
  for (let r = 0; r < n; r++) {
    const pr = sigmoid(eta[r]);
    probs[r] = pr;
    weights[r] = pr * (1 - pr);
    if ((pr >= 0.5 ? 1 : 0) === y[r]) {
      correct++;
    }
  }

  const { H } = computeWeightedInfoAndGradient(X, y, probs, weights, addIntercept);
  let cov: number[][] | null;
  try {
    cov = inverse(H);
  } catch {
    throw new Error(
      "Unable to compute standard errors (information matrix is singular)."
    );
  }
  if (!cov) {
    throw new Error(
      "Unable to compute standard errors (information matrix is singular)."
    );
  }

  const standardErrors = new Array<number>(p);
  for (let i = 0; i < p; i++) {
    const variance = cov[i][i];
    if (!Number.isFinite(variance) || variance < 0) {
      throw new Error("Unable to compute valid standard errors for logistic regression.");
    }
    standardErrors[i] = Math.sqrt(variance);
  }

  const confidenceIntervals = computeConfidenceIntervals(beta, standardErrors, confidenceLevel);
  const zScores = computeZScores(beta, standardErrors);
  const pValues = zScores.map((z) => 2 * (1 - normalCDF(Math.abs(z))));
  const oddsRatios = beta.map((b) => Math.exp(b));
  const pseudoRSquared = 1 - ll / nullLogLikelihood;

  return {
    coefficients: beta,
    standardErrors,
    confidenceIntervals,
    zScores,
    pValues,
    oddsRatios,
    pseudoRSquared,
    logLikelihood: ll,
    nullLogLikelihood,
    accuracy: correct / n,
    iterations,
  };
}

