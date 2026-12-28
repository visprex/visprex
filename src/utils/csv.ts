import { Value } from "@/schema";

export type ColumnarDataset = {
  keys: string[];
  matrix: Value[][];
};

export type ColumnarAccumulatorOptions = {
  replaceMissingWithZero?: boolean;
};

/**
 * Streams row arrays from PapaParse (with `header: false`) directly into column-major arrays,
 * avoiding allocation of N intermediate row objects (`Record<string, Value>`).
 */
export function createColumnarAccumulator(options: ColumnarAccumulatorOptions = {}) {
  const { replaceMissingWithZero = false } = options;
  let keys: string[] | null = null;
  let columns: Value[][] = [];
  let nCols = 0;

  function pushChunk(rows: Value[][]): void {
    const nRows = rows.length;
    let startRow = 0;

    if (keys === null) {
      while (startRow < nRows && (!rows[startRow] || rows[startRow].length === 0)) {
        startRow++;
      }
      if (startRow >= nRows) return;

      const headerRow = rows[startRow++];
      nCols = headerRow.length;
      keys = new Array<string>(nCols);
      columns = new Array<Value[]>(nCols);
      for (let c = 0; c < nCols; c++) {
        keys[c] = String(headerRow[c]);
        columns[c] = [];
      }
    }

    if (replaceMissingWithZero) {
      for (let r = startRow; r < nRows; r++) {
        const row = rows[r];
        if (!row || row.length === 0) continue;
        for (let c = 0; c < nCols; c++) {
          const v = row[c];
          columns[c].push(
            v === "" || v === "NA" || v === "NaN" || v === null || v === undefined ? 0 : v
          );
        }
      }
    } else {
      for (let r = startRow; r < nRows; r++) {
        const row = rows[r];
        if (!row || row.length === 0) continue;
        for (let c = 0; c < nCols; c++) {
          columns[c].push(row[c]);
        }
      }
    }
  }

  function finalize(): ColumnarDataset {
    return {
      keys: keys ?? [],
      matrix: columns,
    };
  }

  return { pushChunk, finalize };
}
