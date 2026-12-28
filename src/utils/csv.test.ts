import { describe, expect, test } from "vitest";
import { createStreamingCsvParser, parseCsvText } from "./csv";

describe("CSV columnar parser", () => {
  test("parses basic CSV with numbers, strings, and empty lines", () => {
    const csv = "a,b,c\n1,x,10.5\n\n-2,y,1e2\n3,z,30\n";
    expect(parseCsvText(csv)).toEqual({
      keys: ["a", "b", "c"],
      matrix: [
        [1, -2, 3],
        ["x", "y", "z"],
        [10.5, 100, 30],
      ],
    });
  });

  test("handles quoted fields, escaped quotes, embedded commas/newlines, CRLF, and UTF-8 BOM", () => {
    const csv = '\uFEFFname,note,val\r\n"Smith, Alice","says ""hi""",42\r\n"Bob","line1\nline2","007"\r\n';
    expect(parseCsvText(csv)).toEqual({
      keys: ["name", "note", "val"],
      matrix: [
        ["Smith, Alice", "Bob"],
        ['says "hi"', "line1\nline2"],
        [42, "007"],
      ],
    });
  });

  test("normalizes empty, NA, and NaN values to 0 when enabled without altering headers", () => {
    const csv = "NA,score\n,NA\nNaN,42\n";
    expect(parseCsvText(csv, { replaceMissingWithZero: true })).toEqual({
      keys: ["NA", "score"],
      matrix: [
        [0, 0],
        [0, 42],
      ],
    });
  });

  test("produces identical output when split across arbitrary streaming chunks", () => {
    const csv = 'id,label,val\r\n1,"a,""b""",3.5\r\n2,"c,d",4\r\n';
    const expected = parseCsvText(csv);

    for (const chunkSize of [1, 2, 5, 13]) {
      const parser = createStreamingCsvParser();
      for (let i = 0; i < csv.length; i += chunkSize) {
        parser.pushText(csv.slice(i, i + chunkSize));
      }
      expect(parser.finalize()).toEqual(expected);
    }
  });

  test("handles empty input gracefully", () => {
    expect(parseCsvText("")).toEqual({ keys: [], matrix: [] });
  });
});
