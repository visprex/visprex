import { Value } from "@/schema";

export type ColumnarDataset = {
  keys: string[];
  matrix: Value[][];
};

export type CsvParseOptions = {
  replaceMissingWithZero?: boolean;
};

function parseStrictNumber(raw: string): number {
  const len = raw.length;
  if (len === 0) return NaN;
  const c0 = raw.charCodeAt(0);
  // Must start with '0'-'9', '-', '+', or '.'
  if ((c0 < 48 || c0 > 57) && c0 !== 45 && c0 !== 43 && c0 !== 46) return NaN;
  // Reject trailing whitespace
  if (raw.charCodeAt(len - 1) <= 32) return NaN;
  // Reject JS hex/binary/octal literals (0x, 0b, 0o)
  if (len > 1 && c0 === 48) {
    const c1 = raw.charCodeAt(1);
    if (c1 === 120 || c1 === 88 || c1 === 98 || c1 === 66 || c1 === 111 || c1 === 79) {
      return NaN;
    }
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
}

function coerceValue(raw: string, wasQuoted: boolean, replaceMissingWithZero: boolean): Value {
  if (replaceMissingWithZero && (raw === "" || raw === "NA" || raw === "NaN")) {
    return 0;
  }
  if (!wasQuoted && raw.length > 0) {
    const num = parseStrictNumber(raw);
    if (!Number.isNaN(num)) {
      return num;
    }
  }
  return raw;
}

/**
 * Streaming RFC 4180 CSV parser that writes directly into column-major arrays
 * without allocating intermediate row arrays or per-cell objects.
 */
export function createStreamingCsvParser(options: CsvParseOptions = {}) {
  const { replaceMissingWithZero = false } = options;
  const missingFallback: Value = replaceMissingWithZero ? 0 : "";

  let keys: string[] | null = null;
  let headerRow: string[] = [];
  let columns: Value[][] = [];
  let nCols = 0;
  let colIdx = 0;

  let inQuotes = false;
  let fieldQuoted = false;
  let field = "";
  let seenFirstChar = false;
  let pendingQuoteClose = false;
  let skipNextLF = false;

  function emitCell(raw: string, quoted: boolean): void {
    if (keys === null) {
      headerRow.push(raw);
    } else if (colIdx < nCols) {
      columns[colIdx].push(coerceValue(raw, quoted, replaceMissingWithZero));
    }
    colIdx++;
  }

  function endRow(lastRaw: string, lastQuoted: boolean): void {
    // Skip empty lines (single unquoted empty field)
    if (colIdx === 0 && lastRaw.length === 0 && !lastQuoted) {
      return;
    }
    emitCell(lastRaw, lastQuoted);

    if (keys === null) {
      nCols = headerRow.length;
      keys = headerRow;
      columns = new Array<Value[]>(nCols);
      for (let c = 0; c < nCols; c++) {
        columns[c] = [];
      }
      headerRow = [];
    } else {
      while (colIdx < nCols) {
        columns[colIdx].push(missingFallback);
        colIdx++;
      }
    }
    colIdx = 0;
  }

  function pushText(chunk: string): void {
    const len = chunk.length;
    let i = 0;

    if (!seenFirstChar && len > 0) {
      seenFirstChar = true;
      if (chunk.charCodeAt(0) === 0xfeff) {
        i = 1;
      }
    }

    while (i < len) {
      const code = chunk.charCodeAt(i);

      if (skipNextLF) {
        skipNextLF = false;
        if (code === 10) {
          i++;
          continue;
        }
      }

      if (pendingQuoteClose) {
        pendingQuoteClose = false;
        if (code === 34) {
          field += '"';
          i++;
          continue;
        }
        inQuotes = false;
        // Fall through to handle current char outside quotes
      }

      if (inQuotes) {
        if (code === 34) {
          pendingQuoteClose = true;
          i++;
        } else {
          const nextQuote = chunk.indexOf('"', i);
          if (nextQuote === -1) {
            field += chunk.slice(i);
            i = len;
          } else {
            field += chunk.slice(i, nextQuote);
            i = nextQuote;
          }
        }
      } else if (code === 34 && field.length === 0 && !fieldQuoted) {
        inQuotes = true;
        fieldQuoted = true;
        i++;
      } else if (code === 44) {
        emitCell(field, fieldQuoted);
        field = "";
        fieldQuoted = false;
        i++;
      } else if (code === 13 || code === 10) {
        endRow(field, fieldQuoted);
        field = "";
        fieldQuoted = false;
        if (code === 13) {
          skipNextLF = true;
        }
        i++;
      } else {
        // Fast-scan unquoted characters up to the next delimiter or newline
        let j = i + 1;
        while (j < len) {
          const c = chunk.charCodeAt(j);
          if (c === 44 || c === 10 || c === 13) break;
          j++;
        }
        // Fast path: complete unquoted cell within this chunk
        if (field.length === 0 && !fieldQuoted && j < len) {
          const term = chunk.charCodeAt(j);
          const slice = chunk.slice(i, j);
          if (term === 44) {
            emitCell(slice, false);
            i = j + 1;
            continue;
          }
          // term is '\n' or '\r'
          endRow(slice, false);
          if (term === 13) {
            skipNextLF = true;
          }
          i = j + 1;
          continue;
        }
        field += chunk.slice(i, j);
        i = j;
      }
    }
  }

  function finalize(): ColumnarDataset {
    if (pendingQuoteClose) {
      inQuotes = false;
      pendingQuoteClose = false;
    }
    if (field.length > 0 || fieldQuoted || colIdx > 0) {
      endRow(field, fieldQuoted);
      field = "";
      fieldQuoted = false;
    }
    return {
      keys: keys ?? [],
      matrix: columns,
    };
  }

  return { pushText, finalize };
}

export function parseCsvText(text: string, options: CsvParseOptions = {}): ColumnarDataset {
  const parser = createStreamingCsvParser(options);
  parser.pushText(text);
  return parser.finalize();
}

export async function parseCsvStream(
  stream: ReadableStream<Uint8Array>,
  options: CsvParseOptions = {}
): Promise<ColumnarDataset> {
  const parser = createStreamingCsvParser(options);
  const decoder = new TextDecoder();
  const reader = stream.getReader();

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.pushText(decoder.decode(value, { stream: true }));
    }
    const tail = decoder.decode();
    if (tail.length > 0) {
      parser.pushText(tail);
    }
  } finally {
    reader.releaseLock();
  }

  return parser.finalize();
}
