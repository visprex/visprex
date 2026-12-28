import { Value } from "@/schema";

export enum TransformType {
    None = "x",
    Log10 = "log10(x)",
    Log10Plus1 = "log10(x+1)",
    Ln = "ln(x)",
    LnPlus1 = "ln(x+1)",
    Squared = "x²",
}

export function transpose(matrix: Value[][]): Value[][] {
    const nRows = matrix.length;
    if (nRows === 0) return [];
    const nCols = matrix[0].length;
    const result: Value[][] = new Array(nCols);
    for (let c = 0; c < nCols; c++) {
        const col = new Array<Value>(nRows);
        for (let r = 0; r < nRows; r++) {
            col[r] = matrix[r][c];
        }
        result[c] = col;
    }
    return result;
}

export function rowsToColumns(rows: Record<string, Value>[], keys: string[]): Value[][] {
    const nRows = rows.length;
    const nCols = keys.length;
    const result: Value[][] = new Array(nCols);
    for (let c = 0; c < nCols; c++) {
        result[c] = new Array<Value>(nRows);
    }
    for (let r = 0; r < nRows; r++) {
        const row = rows[r];
        for (let c = 0; c < nCols; c++) {
            result[c][r] = row[keys[c]];
        }
    }
    return result;
}

export function log10Transform(array: number[]): number[] {
    return array.map((value: number) => Math.log10(value));
}

export function log10Plus1Transform(array: number[]): number[] {
    return array.map((value: number) => Math.log10(value+1));
}

export function logETransform(array: number[]): number[] {
    return array.map((value: number) => Math.log(value));
}

export function logEPlus1Transform(array: number[]): number[] {
    return array.map((value: number) => Math.log(value+1));
}

export function squaredTransform(array: number[]): number[] {
    return array.map((value: number) => value ** 2);
}

export const transformOps: Record<TransformType, (value: number) => number> = {
    [TransformType.None]: (value: number) => value,
    [TransformType.Log10]: (value: number) => Math.log10(value),
    [TransformType.Log10Plus1]: (value: number) => Math.log10(value + 1),
    [TransformType.Ln]: (value: number) => Math.log(value),
    [TransformType.LnPlus1]: (value: number) => Math.log(value + 1),
    [TransformType.Squared]: (value: number) => value ** 2,
};

export function validateTransform(transform: TransformType, min: number): string | null {
    switch (transform) {
        case TransformType.Ln:
        case TransformType.Log10:
            return min <= 0 ? "Error: All numbers must be positive for log transform." : null;
        case TransformType.LnPlus1:
            return min <= -1 ? "Error: All numbers must be greater than -1 for ln(x+1) transform." : null;
        case TransformType.Log10Plus1:
            return min <= -1 ? "Error: All numbers must be greater than -1 for log10(x+1) transform." : null;
        default:
            return null;
    }
}

export function computeTransformedDomain(
    min: number,
    max: number,
    transform: TransformType,
    padNone: boolean = false
): [number, number] {
    if (transform === TransformType.None) {
        return padNone ? [min - 1, max + 1] : [min, max];
    }
    if (transform === TransformType.Squared) {
        const minSq = min * min;
        const maxSq = max * max;
        const upper = Math.max(minSq, maxSq);
        const lower = min < 0 && max > 0 ? 0 : Math.min(minSq, maxSq);
        return [lower, upper];
    }
    const op = transformOps[transform];
    return [op(min), op(max)];
}

export function applyTransform(values: number[], transform: TransformType): number[] {
    if (transform === TransformType.None) {
        return values;
    }
    const op = transformOps[transform];
    const len = values.length;
    const out = new Array<number>(len);
    for (let i = 0; i < len; i++) {
        out[i] = op(values[i]);
    }
    return out;
}
