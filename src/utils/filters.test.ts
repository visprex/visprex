import { describe, expect, test } from "vitest";
import { filterMatrix, filterRowIndices, Operator } from "./filters";
import { DataType, Schema, Value } from "@/schema";

describe("filterMatrix & filterRowIndices", () => {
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

  test("returns original matrix / null indices when no filters are given", () => {
    expect(filterRowIndices(matrix, [], schema)).toBeNull();
    expect(filterMatrix(matrix, [], schema)).toBe(matrix);
  });

  test("filters by number, categorical, and datetime predicates", () => {
    const activeFilters = [
      { type: DataType.Number as const, schemaKey: "score", operator: Operator.GreaterThanOrEqual, value: 20 },
      { type: DataType.Categorical as const, schemaKey: "group", operator: Operator.Equal, value: "A" },
      { type: DataType.DateTime as const, schemaKey: "date", operator: Operator.GreaterThanOrEqual, value: "2023-02-01" },
    ];

    expect(Array.from(filterRowIndices(matrix, activeFilters, schema)!)).toEqual([2]);
    expect(filterMatrix(matrix, activeFilters, schema)).toEqual([[30], ["A"], ["2023-03-01"]]);
  });

  test("returns empty columns / empty Int32Array when filters match zero rows", () => {
    const activeFilters = [
      { type: DataType.Number as const, schemaKey: "score", operator: Operator.GreaterThan, value: 999 },
    ];
    expect(filterRowIndices(matrix, activeFilters, schema)!.length).toBe(0);
    expect(filterMatrix(matrix, activeFilters, schema)).toEqual([[], [], []]);
  });

  test("returns original matrix / null indices when filters match all rows", () => {
    const activeFilters = [
      { type: DataType.Number as const, schemaKey: "score", operator: Operator.GreaterThanOrEqual, value: 0 },
    ];
    expect(filterRowIndices(matrix, activeFilters, schema)).toBeNull();
    expect(filterMatrix(matrix, activeFilters, schema)).toBe(matrix);
  });
});
