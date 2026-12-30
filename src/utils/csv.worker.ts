import { Schema, inferSchema } from "@/schema";
import { ColumnarDataset, CsvParseOptions, parseCsvStream, parseCsvText } from "./csv";

export type CsvWorkerRequest =
  | { id: number; kind: "url"; url: string; options?: CsvParseOptions }
  | { id: number; kind: "file"; file: File; options?: CsvParseOptions };

export type CsvWorkerResponse =
  | { id: number; ok: true; dataset: ColumnarDataset; schema: Schema[] }
  | { id: number; ok: false; error: string };

self.onmessage = async (event: MessageEvent<CsvWorkerRequest>) => {
  const req = event.data;
  try {
    let dataset: ColumnarDataset;
    if (req.kind === "url") {
      const res = await fetch(req.url);
      if (!res.ok) {
        throw new Error(`Failed to fetch dataset (${res.status})`);
      }
      dataset = res.body
        ? await parseCsvStream(res.body, req.options)
        : parseCsvText(await res.text(), req.options);
    } else {
      dataset =
        typeof req.file.stream === "function"
          ? await parseCsvStream(req.file.stream(), req.options)
          : parseCsvText(await req.file.text(), req.options);
    }

    const schema =
      dataset.keys.length > 0 && dataset.matrix.length > 0
        ? inferSchema(dataset.keys, dataset.matrix)
        : [];

    const response: CsvWorkerResponse = { id: req.id, ok: true, dataset, schema };
    self.postMessage(response);
  } catch (err) {
    const response: CsvWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
