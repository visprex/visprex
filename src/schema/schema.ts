export enum DataType {
  Number = 'Numerical',
  Categorical = 'Categorical',
  DateTime = 'DateTime'
}

export type NumberSchema = {
  type: DataType.Number,
  rows: number,
  index: number,
  key: string
  range: {
    min: number,
    max: number,
  }
  mean: number
}

export type CategoricalSchema = {
  type: DataType.Categorical,
  rows: number,
  index: number,
  key: string,
  frequencies: {
    [key: string]: number
  }
}

export type DateTimeSchema = {
  type: DataType.DateTime,
  rows: number,
  index: number,
  key: string
  range: {
    minUnix: number,
    maxUnix: number,
    minDateTime: string,
    maxDateTime: string,
  }
  frequencies: {
    [key: string]: number
  }
}

export type Schema = NumberSchema | CategoricalSchema | DateTimeSchema;

export type Value = number | string;

export type Dataset = {
  id: number;
  keys: string[];
  matrix: Value[][];
  schema: Schema[];
  rowCount: number;
};

export const MAX_CATEGORICAL_LEVELS = 20;

export type CategoricalEligibility = {
  eligible: boolean;
  isBinary: boolean;
  levelCount: number;
  reason?: string;
};

/**
 * Evaluates whether a schema column is eligible as a categorical predictor (2..maxLevels)
 * and whether it is a binary categorical target (exactly 2 levels).
 */
export function getCategoricalEligibility(
  schemaItem: Schema,
  maxLevels: number = MAX_CATEGORICAL_LEVELS
): CategoricalEligibility {
  if (schemaItem.type !== DataType.Categorical) {
    return { eligible: false, isBinary: false, levelCount: 0 };
  }
  const levelCount = Object.keys(schemaItem.frequencies).length;
  if (levelCount < 2) {
    return {
      eligible: false,
      isBinary: false,
      levelCount,
      reason: "Only 1 unique level (constant column)",
    };
  }
  if (levelCount > maxLevels) {
    return {
      eligible: false,
      isBinary: false,
      levelCount,
      reason: `${levelCount} unique levels exceeds the limit of ${maxLevels}`,
    };
  }
  return {
    eligible: true,
    isBinary: levelCount === 2,
    levelCount,
  };
}
