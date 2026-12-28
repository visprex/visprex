import { DataType, Schema, NumberSchema, Value } from "@/schema";

export type Correlation = {
  x: string;
  y: string;
  coef: number;
};

export function calculateCorrelations(matrix: Value[][], schema: Schema[]): Correlation[] {
  const nCols = matrix.length;
  if (nCols === 0) return [];
  const nRows = matrix[0].length;

  const centered: (Float64Array | null)[] = new Array(nCols);
  const norms = new Float64Array(nCols);

  for (let c = 0; c < nCols; c++) {
    if (schema[c].type !== DataType.Number) {
      centered[c] = null;
      norms[c] = NaN;
      continue;
    }
    const mean = (schema[c] as NumberSchema).mean;
    const col = matrix[c];
    const buf = new Float64Array(nRows);
    let ss = 0;
    for (let r = 0; r < nRows; r++) {
      const diff = (col[r] as number) - mean;
      buf[r] = diff;
      ss += diff * diff;
    }
    centered[c] = buf;
    norms[c] = Math.sqrt(ss);
  }

  const coefMatrix = new Float64Array(nCols * nCols);

  for (let colX = 0; colX < nCols; colX++) {
    coefMatrix[colX * nCols + colX] = 1;
    const vecX = centered[colX];
    const normX = norms[colX];

    for (let colY = colX + 1; colY < nCols; colY++) {
      const vecY = centered[colY];
      let coef: number;
      if (vecX === null || vecY === null) {
        coef = NaN;
      } else {
        let dot = 0;
        for (let r = 0; r < nRows; r++) {
          dot += vecX[r] * vecY[r];
        }
        coef = dot / (normX * norms[colY]);
      }
      coefMatrix[colX * nCols + colY] = coef;
      coefMatrix[colY * nCols + colX] = coef;
    }
  }

  const correlations: Correlation[] = new Array(nCols * nCols);
  let idx = 0;
  for (let colX = 0; colX < nCols; colX++) {
    const keyX = schema[colX].key;
    const rowOffset = colX * nCols;
    for (let colY = 0; colY < nCols; colY++) {
      correlations[idx++] = {
        x: keyX,
        y: schema[colY].key,
        coef: coefMatrix[rowOffset + colY],
      };
    }
  }

  return correlations;
}
