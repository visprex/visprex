import { Schema, inferSchema } from "@/schema";
import { ColumnarDataset, CsvParseOptions, parseCsvStream, parseCsvText } from "./csv";
import type { CsvWorkerRequest, CsvWorkerResponse } from "./csv.worker";

export type ParsedCsvPayload = ColumnarDataset & { schema: Schema[] };

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<
  number,
  { resolve: (payload: ParsedCsvPayload) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL("./csv.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<CsvWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve({ ...msg.dataset, schema: msg.schema });
      } else {
        entry.reject(new Error(msg.error));
      }
    };
    worker.onerror = (err) => {
      sharedWorker = null;
      const error = new Error(err.message || "CSV worker failed");
      for (const entry of pending.values()) {
        entry.reject(error);
      }
      pending.clear();
    };
    sharedWorker = worker;
    return worker;
  } catch {
    return null;
  }
}

async function runOnMainThread(
  source: { kind: "url"; url: string } | { kind: "file"; file: File },
  options?: CsvParseOptions
): Promise<ParsedCsvPayload> {
  let dataset: ColumnarDataset;
  if (source.kind === "url") {
    const res = await fetch(source.url);
    if (!res.ok) throw new Error(`Failed to fetch dataset (${res.status})`);
    dataset = res.body
      ? await parseCsvStream(res.body, options)
      : parseCsvText(await res.text(), options);
  } else {
    dataset =
      typeof source.file.stream === "function"
        ? await parseCsvStream(source.file.stream(), options)
        : parseCsvText(await source.file.text(), options);
  }
  const schema =
    dataset.keys.length > 0 && dataset.matrix.length > 0
      ? inferSchema(dataset.keys, dataset.matrix)
      : [];
  return { ...dataset, schema };
}

/**
 * Parses a remote CSV URL or local File and infers its schema off the main thread
 * using a dedicated Web Worker, falling back to the main thread if Workers are unavailable.
 */
export async function loadCsvDataset(
  source: { kind: "url"; url: string } | { kind: "file"; file: File },
  options?: CsvParseOptions
): Promise<ParsedCsvPayload> {
  const worker = getWorker();
  if (!worker) {
    return runOnMainThread(source, options);
  }
  const id = nextRequestId++;
  return new Promise<ParsedCsvPayload>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const req: CsvWorkerRequest =
      source.kind === "url"
        ? { id, kind: "url", url: source.url, options }
        : { id, kind: "file", file: source.file, options };
    worker.postMessage(req);
  });
}
