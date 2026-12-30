import { DataType, Schema, CategoricalSchema, NumberSchema, DateTimeSchema, Value } from './schema';
import { formatDateTime, parseDateTimeToUnixMs } from './datetime';

function analyzeNumerical(column: Value[]): { min: number; max: number; mean: number } | null {
  const len = column.length;
  if (len === 0) return null;

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;

  for (let i = 0; i < len; i++) {
    const v = column[i];
    if (v === null || v === undefined) {
      continue;
    }
    if (typeof v !== 'number' || Number.isNaN(v)) {
      return null;
    }
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    count++;
  }

  if (count === 0) return null;
  return { min, max, mean: sum / count };
}

function analyzeDateTime(
  column: Value[],
  nowMs: number
): { minUnix: number; maxUnix: number; frequencies: Record<string, number> } | null {
  const len = column.length;
  const parsedCache = new Map<Value, number>();
  const frequencies: Record<string, number> = Object.create(null);
  let minUnix = Infinity;
  let maxUnix = -Infinity;
  let fallbackMinUnix = Infinity;
  let fallbackMaxUnix = -Infinity;

  for (let i = 0; i < len; i++) {
    const v = column[i];
    let unixMs = parsedCache.get(v);
    if (unixMs === undefined) {
      unixMs = parseDateTimeToUnixMs(v);
      if (Number.isNaN(unixMs)) {
        return null;
      }
      parsedCache.set(v, unixMs);
    }

    if (unixMs < fallbackMinUnix) fallbackMinUnix = unixMs;
    if (unixMs > fallbackMaxUnix) fallbackMaxUnix = unixMs;

    if (unixMs > 0 && unixMs < minUnix) {
      minUnix = unixMs;
    }
    if (unixMs < nowMs && unixMs > maxUnix) {
      maxUnix = unixMs;
    }

    const freqKey = v === null || v === undefined || v === '' ? 'N/A' : String(v);
    frequencies[freqKey] = (frequencies[freqKey] || 0) + 1;
  }

  return {
    minUnix: minUnix === Infinity ? fallbackMinUnix : minUnix,
    maxUnix: maxUnix === -Infinity ? fallbackMaxUnix : maxUnix,
    frequencies: { ...frequencies },
  };
}

function countCategoricalFrequencies(column: Value[]): Record<string, number> {
  const frequencies: Record<string, number> = Object.create(null);
  const len = column.length;
  for (let i = 0; i < len; i++) {
    const v = column[i];
    const freqKey = v === null || v === undefined ? 'N/A' : String(v);
    frequencies[freqKey] = (frequencies[freqKey] || 0) + 1;
  }
  return { ...frequencies };
}

export function inferSchema(keys: string[], matrix: Value[][]): Schema[] {
  if (keys.length === 0 || matrix.length === 0) {
    return [];
  }

  const rows = matrix[0].length;
  const nowMs = Math.floor(Date.now() / 1000) * 1000;

  return keys.map((key: string, index: number) => {
    const column = matrix[index];

    const numericStats = analyzeNumerical(column);
    if (numericStats !== null) {
      return {
        type: DataType.Number,
        rows,
        index,
        key,
        range: {
          min: numericStats.min,
          max: numericStats.max,
        },
        mean: numericStats.mean,
      } as NumberSchema;
    }

    const dateStats = analyzeDateTime(column, nowMs);
    if (dateStats !== null) {
      return {
        type: DataType.DateTime,
        rows,
        index,
        key,
        range: {
          minUnix: dateStats.minUnix,
          maxUnix: dateStats.maxUnix,
          minDateTime: formatDateTime(dateStats.minUnix),
          maxDateTime: formatDateTime(dateStats.maxUnix),
        },
        frequencies: dateStats.frequencies,
      } as DateTimeSchema;
    }

    return {
      type: DataType.Categorical,
      rows,
      index,
      key,
      frequencies: countCategoricalFrequencies(column),
    } as CategoricalSchema;
  });
}
