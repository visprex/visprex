import {
  CategoricalEligibility,
  DataType,
  MAX_CATEGORICAL_LEVELS,
  Schema,
  Value,
  getCategoricalEligibility,
} from "@/schema";

export { MAX_CATEGORICAL_LEVELS, getCategoricalEligibility };
export type { CategoricalEligibility };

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

const TRUTHY_LABELS = new Set(["yes", "true", "1", "positive", "survived", "y", "t"]);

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
