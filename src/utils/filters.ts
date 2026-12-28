import { DataType, Schema, Value } from "@/schema";

export enum Operator {
  Equal = "=",
  NotEqual = "!=",
  GreaterThan = ">",
  GreaterThanOrEqual = ">=",
  LessThan = "<",
  LessThanOrEqual = "<=",
}

export type CategoricalFilter = {
  type: DataType.Categorical;
  schemaKey: string;
  operator: Operator;
  value: string;
};

export type NumberFilter = {
  type: DataType.Number;
  schemaKey: string;
  operator: Operator;
  value: number;
};

export type DateTimeFilter = {
  type: DataType.DateTime;
  schemaKey: string;
  operator: Operator;
  value: string;
};

export type Filter = CategoricalFilter | NumberFilter | DateTimeFilter;

type CompiledFilter =
  | {
      type: DataType.Categorical;
      colIndex: number;
      operator: Operator;
      value: string;
    }
  | {
      type: DataType.Number;
      colIndex: number;
      operator: Operator;
      value: number;
    }
  | {
      type: DataType.DateTime;
      colIndex: number;
      operator: Operator;
      timeValue: number;
      cache: Map<string, number>;
    };

function applyCategoricalFilter(value: string, operator: Operator, target: string): boolean {
  switch (operator) {
    case Operator.Equal:
      return value === target;
    case Operator.NotEqual:
      return value !== target;
    default:
      return false;
  }
}

function applyNumberFilter(value: number, operator: Operator, target: number): boolean {
  switch (operator) {
    case Operator.Equal:
      return value === target;
    case Operator.NotEqual:
      return value !== target;
    case Operator.GreaterThan:
      return value > target;
    case Operator.GreaterThanOrEqual:
      return value >= target;
    case Operator.LessThan:
      return value < target;
    case Operator.LessThanOrEqual:
      return value <= target;
    default:
      return false;
  }
}

function applyDateTimeFilter(
  value: string,
  operator: Operator,
  targetTime: number,
  cache: Map<string, number>
): boolean {
  let rowTime = cache.get(value);
  if (rowTime === undefined) {
    rowTime = new Date(value).getTime();
    cache.set(value, rowTime);
  }
  switch (operator) {
    case Operator.GreaterThanOrEqual:
      return rowTime >= targetTime;
    case Operator.LessThanOrEqual:
      return rowTime <= targetTime;
    default:
      return false;
  }
}

export function filterMatrix(matrix: Value[][], filters: Filter[], schema: Schema[]): Value[][] {
  if (filters.length === 0 || matrix.length === 0) {
    return matrix;
  }

  const schemaByKey = new Map<string, Schema>();
  for (let i = 0; i < schema.length; i++) {
    schemaByKey.set(schema[i].key, schema[i]);
  }

  const compiledFilters: CompiledFilter[] = [];
  for (let i = 0; i < filters.length; i++) {
    const f = filters[i];
    const schemaItem = schemaByKey.get(f.schemaKey);
    if (schemaItem === undefined) {
      return matrix.map(() => []);
    }
    if (schemaItem.type === DataType.Categorical) {
      compiledFilters.push({
        type: DataType.Categorical,
        colIndex: schemaItem.index,
        operator: f.operator,
        value: (f as CategoricalFilter).value,
      });
    } else if (schemaItem.type === DataType.DateTime) {
      compiledFilters.push({
        type: DataType.DateTime,
        colIndex: schemaItem.index,
        operator: f.operator,
        timeValue: new Date((f as DateTimeFilter).value).getTime(),
        cache: new Map<string, number>(),
      });
    } else {
      compiledFilters.push({
        type: DataType.Number,
        colIndex: schemaItem.index,
        operator: f.operator,
        value: (f as NumberFilter).value,
      });
    }
  }

  const nCols = matrix.length;
  const nRows = matrix[0].length;
  const nFilters = compiledFilters.length;
  const matchingIndices: number[] = [];

  for (let r = 0; r < nRows; r++) {
    let matches = true;
    for (let fIdx = 0; fIdx < nFilters; fIdx++) {
      const cf = compiledFilters[fIdx];
      const value = matrix[cf.colIndex][r];
      if (cf.type === DataType.Categorical) {
        if (!applyCategoricalFilter(value as string, cf.operator, cf.value)) {
          matches = false;
          break;
        }
      } else if (cf.type === DataType.DateTime) {
        if (!applyDateTimeFilter(value as string, cf.operator, cf.timeValue, cf.cache)) {
          matches = false;
          break;
        }
      } else {
        if (!applyNumberFilter(value as number, cf.operator, cf.value)) {
          matches = false;
          break;
        }
      }
    }
    if (matches) {
      matchingIndices.push(r);
    }
  }

  const matchCount = matchingIndices.length;
  if (matchCount === 0) {
    return matrix.map(() => []);
  }
  if (matchCount === nRows) {
    return matrix;
  }

  const result: Value[][] = new Array(nCols);
  for (let c = 0; c < nCols; c++) {
    const srcCol = matrix[c];
    const dstCol = new Array<Value>(matchCount);
    for (let i = 0; i < matchCount; i++) {
      dstCol[i] = srcCol[matchingIndices[i]];
    }
    result[c] = dstCol;
  }

  return result;
}
