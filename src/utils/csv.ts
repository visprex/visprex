import { Value } from "@/schema";

export type ColumnarDataset = {
  keys: string[];
  matrix: Value[][];
};

export type CsvParseOptions = {
  replaceMissingWithZero?: boolean;
};

const NUMERIC_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function coerceValue(raw: string, wasQuoted: boolean, replaceMissingWithZero: boolean): Value {
  if (replaceMissingWithZero && (raw === "" || raw === "NA" || raw === "NaN")) {
    return 0;
  }
  if (!wasQuoted && raw.length > 0 && NUMERIC_RE.test(raw)) {
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return num;
    }
  }
  return raw;
}

/**
 * Streaming RFC 4180 CSV parser that writes directly into column-major arrays
 * without allocating intermediate row arrays or row objects.
 */
export function createStreamingCsvParser(options: CsvParseOptions = {}) {
  const { replaceMissingWithZero = false } = options;

  let keys: string[] | null = null;
  let columns: Value[][] = [];
  let nCols = 0;

  let inQuotes = false;
  let fieldQuoted = false;
  let field = "";
  let currentRow: { value: string; quoted: boolean }[] = [];
  let seenFirstChar = false;
  let pendingQuoteClose = false;
  let skipNextLF = false;

  function flushRow(): void {
    if (currentRow.length === 0) return;
    if (currentRow.length === 1 && currentRow[0].value === "" && !currentRow[0].quoted) {
      currentRow = [];
      return;
    }

    if (keys === null) {
      nCols = currentRow.length;
      keys = new Array<string>(nCols);
      columns = new Array<Value[]>(nCols);
      for (let c = 0; c < nCols; c++) {
        keys[c] = currentRow[c].value;
        columns[c] = [];
      }
    } else {
      for (let c = 0; c < nCols; c++) {
        const cell = currentRow[c];
        if (cell === undefined) {
          columns[c].push(replaceMissingWithZero ? 0 : "");
        } else {
          columns[c].push(coerceValue(cell.value, cell.quoted, replaceMissingWithZero));
        }
      }
    }
    currentRow = [];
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
      const ch = chunk[i];

      if (skipNextLF) {
        skipNextLF = false;
        if (ch === "\n") {
          i++;
          continue;
        }
      }

      if (pendingQuoteClose) {
        pendingQuoteClose = false;
        if (ch === '"') {
          field += '"';
          i++;
          continue;
        }
        inQuotes = false;
        // Fall through to handle `ch` outside quotes
      }

      if (inQuotes) {
        if (ch === '"') {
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
      } else if (ch === '"' && field.length === 0 && !fieldQuoted) {
        inQuotes = true;
        fieldQuoted = true;
        i++;
      } else if (ch === ",") {
        currentRow.push({ value: field, quoted: fieldQuoted });
        field = "";
        fieldQuoted = false;
        i++;
      } else if (ch === "\r" || ch === "\n") {
        currentRow.push({ value: field, quoted: fieldQuoted });
        field = "";
        fieldQuoted = false;
        flushRow();
        if (ch === "\r") {
          skipNextLF = true;
        }
        i++;
      } else {
        // Fast-scan unquoted characters up to the next delimiter or newline
        let j = i + 1;
        while (j < len) {
          const c = chunk.charCodeAt(j);
          if (c === 44 || c === 10 || c === 13) break; // ',', '\n', '\r'
          j++;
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
    if (field.length > 0 || fieldQuoted || currentRow.length > 0) {
      currentRow.push({ value: field, quoted: fieldQuoted });
      field = "";
      fieldQuoted = false;
      flushRow();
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
