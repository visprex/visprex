import { describe, expect, test } from "vitest";
import { filterMatrix, Operator } from "./filters";
import { DataType, Schema, Value } from "@/schema";
import { rowsToColumns } from "./transform";

describe("filterMatrix", () => {
  const schema: Schema[] = [
    { key: "score", type: DataType.Number, rows: 4, index: 0, range: { min: 10, max: 40 }, mean: 25 },
    { key: "group", type: DataType.Categorical, rows: 4, index: 1, frequencies: { A: 2, B: 2 } },
    {
      key: "date",
      type: DataType.DateTime,
      rows: 4,
      index: 2,
      range: {
        minUnix: new Date("2023-01-01").getTime(),
        maxUnix: new Date("2023-04-01").getTime(),
        minDateTime: "2023-01-01 00:00:00",
        maxDateTime: "2023-04-01 00:00:00",
      },
      frequencies: { "2023-01-01": 1, "2023-02-01": 1, "2023-03-01": 1, "2023-04-01": 1 },
    },
  ];

  const matrix: Value[][] = [
    [10, 20, 30, 40],
    ["A", "B", "A", "B"],
    ["2023-01-01", "2023-02-01", "2023-03-01", "2023-04-01"],
  ];

  test("returns original matrix when no filters are given", () => {
    expect(filterMatrix(matrix, [], schema)).toBe(matrix);
  });

  test("filters by number, categorical, and datetime predicates", () => {
    const filtered = filterMatrix(
      matrix,
      [
        { type: DataType.Number, schemaKey: "score", operator: Operator.GreaterThanOrEqual, value: 20 },
        { type: DataType.Categorical, schemaKey: "group", operator: Operator.Equal, value: "A" },
        { type: DataType.DateTime, schemaKey: "date", operator: Operator.GreaterThanOrEqual, value: "2023-02-01" },
      ],
      schema
    );

    expect(filtered).toEqual([[30], ["A"], ["2023-03-01"]]);
  });

  test("returns empty columns when filters match zero rows", () => {
    const filtered = filterMatrix(
      matrix,
      [{ type: DataType.Number, schemaKey: "score", operator: Operator.GreaterThan, value: 999 }],
      schema
    );
    expect(filtered).toEqual([[], [], []]);
  });

  test("returns original matrix when filters match all rows", () => {
    const filtered = filterMatrix(
      matrix,
      [{ type: DataType.Number, schemaKey: "score", operator: Operator.GreaterThanOrEqual, value: 0 }],
      schema
    );
    expect(filtered).toBe(matrix);
  });
});

describe("rowsToColumns", () => {
  test("converts row objects directly to column-major matrix", () => {
    const rows: Record<string, Value>[] = [
      { a: 1, b: "x" },
      { a: 2, b: "y" },
      { a: 3, b: "z" },
    ];
    expect(rowsToColumns(rows, ["a", "b"])).toEqual([
      [1, 2, 3],
      ["x", "y", "z"],
    ]);
  });
});
