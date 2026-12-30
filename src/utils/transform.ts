export enum TransformType {
  None = "x",
  Log10 = "log10(x)",
  Log10Plus1 = "log10(x+1)",
  Ln = "ln(x)",
  LnPlus1 = "ln(x+1)",
  Squared = "x²",
}

export const TRANSFORM_OPTIONS: readonly TransformType[] = [
  TransformType.None,
  TransformType.Squared,
  TransformType.Log10,
  TransformType.Log10Plus1,
  TransformType.Ln,
  TransformType.LnPlus1,
];

export function formatTransformLabel(transform: TransformType, axis: string = "x"): string {
  switch (transform) {
    case TransformType.None:
      return axis;
    case TransformType.Squared:
      return `${axis}²`;
    case TransformType.Ln:
      return `ln(${axis})`;
    case TransformType.LnPlus1:
      return `ln(${axis}+1)`;
    case TransformType.Log10:
      return `log10(${axis})`;
    case TransformType.Log10Plus1:
      return `log10(${axis}+1)`;
    default:
      return axis;
  }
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
