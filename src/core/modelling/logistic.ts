import { inverse } from "../matrix";
import {
  ConfidenceLevel,
  computeConfidenceIntervals,
  computeTwoSidedPValues,
  computeZScores,
  predictLinear,
} from "./stats";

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
 * Performs Binary Logistic Regression via Iteratively Reweighted Least Squares (IRLS / Newton-Raphson)
 * with backtracking line search for numerical stability.
 */
export function logisticRegression(
  X: number[][],
  y: number[],
  confidenceLevel: ConfidenceLevel = 0.95,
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

  let eta = predictLinear(X, beta, addIntercept);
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

    let step = 1;
    let nextBeta = beta;
    let nextEta = eta;
    let nextLL = ll;
    while (step >= 1e-6) {
      const candidate = new Array<number>(p);
      for (let i = 0; i < p; i++) {
        candidate[i] = beta[i] + step * delta[i];
      }
      const candEta = predictLinear(X, candidate, addIntercept);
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
    throw new Error("Unable to compute standard errors (information matrix is singular).");
  }
  if (!cov) {
    throw new Error("Unable to compute standard errors (information matrix is singular).");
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
  const pValues = computeTwoSidedPValues(zScores);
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
