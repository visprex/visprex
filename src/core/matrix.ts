export function vectorToMatrix(vec: number[]): number[][] {
  const n = vec.length;
  const result: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = [vec[i]];
  }
  return result;
}

export function flatten(matrix: number[][]): number[] {
  const n = matrix.length;
  const result: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = matrix[i][0];
  }
  return result;
}

export function multiply(A: number[][], B: number[][]): number[][] {
  const m = A.length;
  if (m === 0 || B.length === 0) return [];
  const kLen = B.length;
  const n = B[0].length;
  const result: number[][] = new Array(m);

  for (let i = 0; i < m; i++) {
    const rowA = A[i];
    const rowC = new Array<number>(n).fill(0);
    for (let k = 0; k < kLen; k++) {
      const aik = rowA[k];
      if (aik === 0) continue;
      const rowB = B[k];
      for (let j = 0; j < n; j++) {
        rowC[j] += aik * rowB[j];
      }
    }
    result[i] = rowC;
  }

  return result;
}

export function transpose(A: number[][]): number[][] {
  const nRows = A.length;
  if (nRows === 0) return [];
  const nCols = A[0].length;
  const result: number[][] = new Array(nCols);
  for (let c = 0; c < nCols; c++) {
    const col = new Array<number>(nRows);
    for (let r = 0; r < nRows; r++) {
      col[r] = A[r][c];
    }
    result[c] = col;
  }
  return result;
}

/*
  LU Decomposition with partial pivoting such that PA = LU
  Reference: https://en.wikipedia.org/wiki/LU_decomposition
*/
export function LUDecomposition(A: number[][]): { L: number[][]; U: number[][]; P: number[][] } {
  const n = A.length;

  const L: number[][] = new Array(n);
  const U: number[][] = new Array(n);
  const P: number[][] = new Array(n);

  for (let i = 0; i < n; i++) {
    const rowL = new Array<number>(n).fill(0);
    rowL[i] = 1;
    L[i] = rowL;

    const rowP = new Array<number>(n).fill(0);
    rowP[i] = 1;
    P[i] = rowP;

    U[i] = A[i].slice();
  }

  for (let i = 0; i < n; i++) {
    let pivot = i;
    let maxVal = Math.abs(U[i][i]);
    for (let k = i + 1; k < n; k++) {
      const absVal = Math.abs(U[k][i]);
      if (absVal > maxVal) {
        maxVal = absVal;
        pivot = k;
      }
    }

    if (pivot !== i) {
      const tmpU = U[i];
      U[i] = U[pivot];
      U[pivot] = tmpU;

      const tmpP = P[i];
      P[i] = P[pivot];
      P[pivot] = tmpP;

      const rowLi = L[i];
      const rowLp = L[pivot];
      for (let j = 0; j < i; j++) {
        const tmp = rowLi[j];
        rowLi[j] = rowLp[j];
        rowLp[j] = tmp;
      }
    }

    const rowUi = U[i];
    const pivotVal = rowUi[i];
    if (pivotVal === 0) throw new Error("Matrix is singular and cannot be decomposed.");

    for (let j = i + 1; j < n; j++) {
      const rowUj = U[j];
      const factor = rowUj[i] / pivotVal;
      L[j][i] = factor;
      rowUj[i] = 0;
      if (factor !== 0) {
        for (let k = i + 1; k < n; k++) {
          rowUj[k] -= factor * rowUi[k];
        }
      }
    }
  }

  return { L, U, P };
}

export function inverse(A: number[][]): number[][] | null {
  const n = A.length;
  const { L, U, P } = LUDecomposition(A);

  for (let i = 0; i < n; i++) {
    if (U[i][i] === 0) return null;
  }

  const Y: number[][] = new Array(n);
  // Forward substitution: Solve LY = P (row-major traversal for cache locality)
  for (let i = 0; i < n; i++) {
    const rowY = P[i].slice();
    const rowL = L[i];
    for (let k = 0; k < i; k++) {
      const lik = rowL[k];
      if (lik === 0) continue;
      const rowYk = Y[k];
      for (let j = 0; j < n; j++) {
        rowY[j] -= lik * rowYk[j];
      }
    }
    Y[i] = rowY;
  }

  const invA: number[][] = new Array(n);
  // Backward substitution: Solve UX = Y (row-major traversal for cache locality)
  for (let i = n - 1; i >= 0; i--) {
    const rowInv = Y[i].slice();
    const rowU = U[i];
    for (let k = i + 1; k < n; k++) {
      const uik = rowU[k];
      if (uik === 0) continue;
      const rowInvK = invA[k];
      for (let j = 0; j < n; j++) {
        rowInv[j] -= uik * rowInvK[j];
      }
    }
    const diag = rowU[i];
    if (diag === 0) return null;
    const invDiag = 1 / diag;
    for (let j = 0; j < n; j++) {
      rowInv[j] *= invDiag;
    }
    invA[i] = rowInv;
  }

  return invA;
}
