export type ConfidenceLevel = 0.90 | 0.95 | 0.99;

const Z_CRITICAL_VALUES: Record<ConfidenceLevel, number> = {
  0.90: 1.645,
  0.95: 1.96,
  0.99: 2.576,
};

/**
 * Generates linear predictor values directly from column-major features and coefficients.
 */
export function predictLinear(
  X: number[][],
  coefficients: number[],
  addIntercept: boolean
): Float64Array {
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
 * Computes Wald confidence intervals for each coefficient.
 */
export function computeConfidenceIntervals(
  coefficients: number[],
  standardErrors: number[],
  confidenceLevel: ConfidenceLevel
): number[][] {
  const z = Z_CRITICAL_VALUES[confidenceLevel];
  return coefficients.map((b, i) => [b - z * standardErrors[i], b + z * standardErrors[i]]);
}

/**
 * Calculates Z-scores for model coefficients.
 */
export function computeZScores(coefficients: number[], standardErrors: number[]): number[] {
  return coefficients.map((b, i) => b / standardErrors[i]);
}

/**
 * Standard normal CDF via Abramowitz & Stegun polynomial approximation.
 */
export function normalCDF(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const prob =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - prob : prob;
}

/**
 * Two-sided p-values from Z-scores.
 */
export function computeTwoSidedPValues(zScores: number[]): number[] {
  return zScores.map((z) => 2 * (1 - normalCDF(Math.abs(z))));
}
