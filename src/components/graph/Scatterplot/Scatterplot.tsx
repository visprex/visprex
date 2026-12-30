import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createLinearScale } from '@/utils/scales';
import { DataType, Dataset, NumberSchema, Value } from '@/schema';
import { Filter, filterRowIndices } from '@/utils/filters';
import { computeTransformedDomain, transformOps, TransformType, validateTransform } from '@/utils/transform';
import { convertNumberNotation } from '@/utils/notation';
import { FilterSelector, FilterRemover } from '@/components/query';
import { ColumnSelector, EmptyState, TransformSelector } from '@/components/ui';
import { ChartTooltip, NumericAxisBottom, NumericAxisLeft, TooltipRow } from '../shared';
import { buildSpatialIndex, findPointAt } from './spatialIndex';

interface ScatterplotProps {
  width: number;
  height: number;
  dataset: Dataset;
}

type HoveredPoint = {
  xPos: number;
  yPos: number;
  values: Value[];
};

const MAX_ROWS_TO_DISPLAY = 1_000_000;
const MARGIN = { top: 30, right: 35, bottom: 30, left: 40 };
const POINT_RADIUS = 8;
const POINT_DIAMETER = POINT_RADIUS * 2;
const TWO_PI = Math.PI * 2;

const spriteCache = new Map<number, HTMLCanvasElement>();

function getPointSprite(dpr: number): HTMLCanvasElement | null {
  const existing = spriteCache.get(dpr);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const size = Math.ceil((POINT_DIAMETER + 2) * dpr);
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#3F51B5';
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.arc(POINT_RADIUS + 1, POINT_RADIUS + 1, POINT_RADIUS, 0, TWO_PI);
  ctx.fill();

  spriteCache.set(dpr, sprite);
  return sprite;
}

export const Scatterplot = ({ width, height, dataset }: ScatterplotProps) => {
  const { matrix, schema, keys, rowCount: totalRows } = dataset;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRectRef = useRef<DOMRect | null>(null);
  const hoveredRowRef = useRef<number>(-1);

  const numberSchema = useMemo(
    () => schema.filter((item) => item.type === DataType.Number) as NumberSchema[],
    [schema]
  );

  const [filterState, setFilterState] = useState<{
    filters: Filter[];
    indices: Int32Array | null;
  }>({ filters: [], indices: null });
  const { filters, indices: filteredIndices } = filterState;

  const [xAxisIdx, setXAxisIdx] = useState(numberSchema[0].index);
  const [yAxisIdx, setYAxisIdx] = useState(numberSchema[1].index);

  const [xTransform, setXTransform] = useState(TransformType.None);
  const [yTransform, setYTransform] = useState(TransformType.None);

  const [errorMessageX, setErrorMessageX] = useState('');
  const [errorMessageY, setErrorMessageY] = useState('');
  const [errorMessageFilter, setErrorMessageFilter] = useState('');

  const [hovered, setHovered] = useState<HoveredPoint | null>(null);

  const boundsWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);

  useEffect(() => {
    canvasRectRef.current = null;
  }, [boundsWidth, boundsHeight]);

  const applyAxisTransform = (
    axisIdx: number,
    transform: TransformType,
    setTransform: React.Dispatch<React.SetStateAction<TransformType>>,
    setError: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const schemaItem = schema[axisIdx];
    if (schemaItem.type !== DataType.Number) return;
    const validationError = validateTransform(transform, schemaItem.range.min);
    if (validationError) {
      setError(validationError);
      setTransform(TransformType.None);
      return;
    }
    setTransform(transform);
    setError('');
  };

  const handleAddFilter = useCallback(
    (newFilter: Filter) => {
      setFilterState((prev) => {
        const nextFilters = [...prev.filters, newFilter];
        const nextIndices = filterRowIndices(matrix, nextFilters, schema);
        if (nextIndices !== null && nextIndices.length === 0) {
          setErrorMessageFilter(
            `error: filter (${newFilter.schemaKey} ${newFilter.operator} ${newFilter.value}) results in empty rows.`
          );
          return prev;
        }
        setErrorMessageFilter('');
        return { filters: nextFilters, indices: nextIndices };
      });
    },
    [matrix, schema]
  );

  const handleRemoveFilter = useCallback(
    (index: number) => {
      setFilterState((prev) => {
        const nextFilters = prev.filters.filter((_, i) => i !== index);
        return {
          filters: nextFilters,
          indices: filterRowIndices(matrix, nextFilters, schema),
        };
      });
    },
    [matrix, schema]
  );

  const xScale = useMemo(() => {
    const xRange = (schema[xAxisIdx] as NumberSchema).range;
    return createLinearScale(
      computeTransformedDomain(xRange.min, xRange.max, xTransform),
      [0, boundsWidth]
    );
  }, [schema, xAxisIdx, xTransform, boundsWidth]);

  const yScale = useMemo(() => {
    const yRange = (schema[yAxisIdx] as NumberSchema).range;
    return createLinearScale(
      computeTransformedDomain(yRange.min, yRange.max, yTransform),
      [boundsHeight, 0]
    );
  }, [schema, yAxisIdx, yTransform, boundsHeight]);

  const rowCount = filteredIndices === null ? totalRows : filteredIndices.length;
  const tooManyRows = rowCount > MAX_ROWS_TO_DISPLAY;

  const spatialIndex = useMemo(() => {
    if (rowCount === 0 || tooManyRows || boundsWidth <= 0 || boundsHeight <= 0) {
      return null;
    }
    const xCol = matrix[xAxisIdx] as number[];
    const yCol = matrix[yAxisIdx] as number[];
    const xOp = transformOps[xTransform];
    const yOp = transformOps[yTransform];
    const xs = new Float32Array(rowCount);
    const ys = new Float32Array(rowCount);

    if (filteredIndices === null) {
      for (let i = 0; i < rowCount; i++) {
        xs[i] = xScale(xOp(xCol[i]));
        ys[i] = yScale(yOp(yCol[i]));
      }
    } else {
      for (let i = 0; i < rowCount; i++) {
        const r = filteredIndices[i];
        xs[i] = xScale(xOp(xCol[r]));
        ys[i] = yScale(yOp(yCol[r]));
      }
    }

    return buildSpatialIndex(xs, ys, boundsWidth, POINT_DIAMETER);
  }, [
    rowCount,
    tooManyRows,
    boundsWidth,
    boundsHeight,
    matrix,
    filteredIndices,
    xAxisIdx,
    yAxisIdx,
    xTransform,
    yTransform,
    xScale,
    yScale,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !spatialIndex || boundsWidth <= 0 || boundsHeight <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(boundsWidth * dpr);
    canvas.height = Math.round(boundsHeight * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, boundsWidth, boundsHeight);

    const { xs, ys } = spatialIndex;
    const len = xs.length;
    const sprite = getPointSprite(dpr);

    if (sprite) {
      const stampSize = POINT_DIAMETER + 2;
      const offset = POINT_RADIUS + 1;
      for (let i = 0; i < len; i++) {
        const x = xs[i];
        const y = ys[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        ctx.drawImage(sprite, x - offset, y - offset, stampSize, stampSize);
      }
    } else {
      ctx.fillStyle = '#3F51B5';
      ctx.globalAlpha = 0.6;
      for (let i = 0; i < len; i++) {
        const x = xs[i];
        const y = ys[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        ctx.beginPath();
        ctx.arc(x, y, POINT_RADIUS, 0, TWO_PI);
        ctx.fill();
      }
    }
  }, [spatialIndex, boundsWidth, boundsHeight]);

  const handleCanvasMouseEnter = useCallback(() => {
    if (canvasRef.current) {
      canvasRectRef.current = canvasRef.current.getBoundingClientRect();
    }
  }, []);

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!spatialIndex || !canvasRef.current) return;
      const rect = canvasRectRef.current ?? canvasRef.current.getBoundingClientRect();
      canvasRectRef.current = rect;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const hitIdx = findPointAt(spatialIndex, mx, my, POINT_RADIUS);
      if (hitIdx === hoveredRowRef.current) return;
      hoveredRowRef.current = hitIdx;

      if (hitIdx === -1) {
        setHovered(null);
        return;
      }

      const sourceRow = filteredIndices === null ? hitIdx : filteredIndices[hitIdx];
      const values = matrix.map((col) => col[sourceRow]);
      setHovered({
        xPos: spatialIndex.xs[hitIdx],
        yPos: spatialIndex.ys[hitIdx],
        values,
      });
    },
    [spatialIndex, filteredIndices, matrix]
  );

  const handleCanvasMouseLeave = useCallback(() => {
    canvasRectRef.current = null;
    if (hoveredRowRef.current !== -1) {
      hoveredRowRef.current = -1;
      setHovered(null);
    }
  }, []);

  if (rowCount === 0) {
    return (
      <>
        <div>No data to display. Consider removing filters.</div>
        <FilterRemover filters={filters} onRemoveFilter={handleRemoveFilter} />
      </>
    );
  }

  return (
    <div id="scatterplot" className="mx-auto">
      {tooManyRows ? (
        <EmptyState>
          Too many rows ({rowCount}) to display in scatter plot. Maximum supported rows is{' '}
          {MAX_ROWS_TO_DISPLAY}.
        </EmptyState>
      ) : (
        <>
          <div className="relative my-5">
            <svg width={width} height={height}>
              <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
                <NumericAxisLeft
                  scale={yScale}
                  height={boundsHeight}
                  width={boundsWidth}
                  pixelsPerTick={40}
                  grid
                />
                <g transform={`translate(0, ${boundsHeight})`}>
                  <NumericAxisBottom
                    scale={xScale}
                    width={boundsWidth}
                    height={boundsHeight}
                    pixelsPerTick={40}
                    grid
                  />
                </g>
              </g>
            </svg>
            <canvas
              ref={canvasRef}
              onMouseEnter={handleCanvasMouseEnter}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              style={{
                width: boundsWidth,
                height: boundsHeight,
                position: 'absolute',
                top: MARGIN.top,
                left: MARGIN.left,
                cursor: hovered ? 'pointer' : 'default',
              }}
            />
            {hovered && (
              <div
                style={{
                  width: boundsWidth,
                  height: boundsHeight,
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  pointerEvents: 'none',
                  marginLeft: MARGIN.left,
                  marginTop: MARGIN.top,
                }}
              >
                <ChartTooltip
                  left={hovered.xPos}
                  top={hovered.yPos < boundsHeight / 2 ? hovered.yPos : hovered.yPos - boundsHeight / 2}
                >
                  {keys.map((key, index) => {
                    const val = hovered.values[index];
                    const formatted =
                      val === undefined || val === null
                        ? 'N/A'
                        : typeof val === 'number'
                        ? convertNumberNotation(val)
                        : val.toString();
                    return <TooltipRow key={key} label={key} value={formatted} />;
                  })}
                </ChartTooltip>
              </div>
            )}
          </div>
          <TransformSelector
            title="X-Axis"
            axisLabel="x"
            value={xTransform}
            disabled={schema[xAxisIdx].type !== DataType.Number}
            errorMessage={errorMessageX}
            onChange={(t) => applyAxisTransform(xAxisIdx, t, setXTransform, setErrorMessageX)}
          />
          <ColumnSelector
            keys={keys}
            isActive={(idx) => idx === xAxisIdx}
            isDisabled={(idx) => schema[idx].type !== DataType.Number}
            onSelect={(idx) => {
              setXAxisIdx(idx);
              setXTransform(TransformType.None);
              setErrorMessageX('');
            }}
          />
          <div className="border-t my-2" />
          <TransformSelector
            title="Y-Axis"
            axisLabel="y"
            value={yTransform}
            disabled={schema[yAxisIdx].type !== DataType.Number}
            errorMessage={errorMessageY}
            onChange={(t) => applyAxisTransform(yAxisIdx, t, setYTransform, setErrorMessageY)}
          />
          <ColumnSelector
            keys={keys}
            isActive={(idx) => idx === yAxisIdx}
            isDisabled={(idx) => schema[idx].type !== DataType.Number}
            onSelect={(idx) => {
              setYAxisIdx(idx);
              setYTransform(TransformType.None);
              setErrorMessageY('');
            }}
          />
          <div className="border-t my-2" />
          <div>
            <div className="mb-2">
              <span className="font-semibold text-gray-500 mb-2">Filters</span>
            </div>
            <FilterSelector schema={schema} onFilterChange={handleAddFilter} />
            {errorMessageFilter.length > 0 && (
              <div className="text-red-400">
                <span>{errorMessageFilter}</span>
              </div>
            )}
            <div className="mt-2 mb-2 flex overflow-x-auto">
              <FilterRemover filters={filters} onRemoveFilter={handleRemoveFilter} />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
