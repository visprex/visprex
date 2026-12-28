import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear } from "d3-scale";
import { Schema, NumberSchema, DataType, Value } from "@/schema";
import { Filter, filterMatrix } from "@/utils/filters";
import { transformOps, TransformType } from "@/utils/transform";
import { Tooltip, InteractionData } from './Tooltip';
import { AxisBottom } from './AxisBottom';
import { AxisLeft } from './AxisLeft';
import { buildSpatialIndex, findPointAt } from './spatialIndex';
import { TooManyRows, MAX_ROWS_TO_DISPLAY_FOR_SCATTERPLOT }  from '@/components/errors';
import { FilterSelector, FilterRemover } from '@/components/query/';

interface ScatterplotProps {
  width: number;
  height: number;
  matrix: Value[][];
  schema: Schema[],
  keys: string[]
}

const displayTransform = (transform: TransformType, axis: string) => {
  switch (transform) {
    case TransformType.None:
      return axis;
    case TransformType.Squared:
      return `${axis}²`;
    case TransformType.Ln:
      return `ln(${axis})`;
    case TransformType.LnPlus1:
      return `ln(${axis}+1)`;
    case TransformType.Log10:
      return `log10(${axis})`;
    case TransformType.Log10Plus1:
      return `log10(${axis}+1)`;
    default:
      return axis;
  }
}

const MARGIN = { top: 30, right: 35, bottom: 30, left: 40 };
const POINT_RADIUS = 8;
const TWO_PI = Math.PI * 2;

export const Scatterplot = ({
  width,
  height,
  matrix,
  schema,
  keys,
} : ScatterplotProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRowRef = useRef<number>(-1);

  const numberSchema = useMemo(
    () => schema.filter((schemaItem) => schemaItem.type === DataType.Number) as NumberSchema[],
    [schema]
  );

  const [filterState, setFilterState] = useState<{ filters: Filter[]; filteredMatrix: Value[][] }>(() => ({
    filters: [],
    filteredMatrix: matrix,
  }));
  const { filters, filteredMatrix } = filterState;

  useEffect(() => {
    setFilterState({ filters: [], filteredMatrix: matrix });
  }, [matrix, schema]);

  const [xAxisIdx, setXAxisIdx] = useState(numberSchema[0].index);
  const [yAxisIdx, setYAxisIdx] = useState(numberSchema[1].index);

  const [xTransform, setXTransform] = useState(TransformType.None);
  const [yTransform, setYTransform] = useState(TransformType.None);
  
  const [errorMessageX, setErrorMessageX] = useState("");
  const [errorMessageY, setErrorMessageY] = useState("");
  const [errorMessageFilter, setErrorMessageFilter] = useState("");

  const [hovered, setHovered] = useState<InteractionData | null>(null);

  const boundsWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);

  function handleXTransform(key: string) {
    const schemaItem = schema[xAxisIdx];
    if (schemaItem.type === DataType.Categorical || schemaItem.type === DataType.DateTime) {
      return;
    }
    switch (key) {
      case TransformType.None:
        setXTransform(TransformType.None);
        setErrorMessageX("");
        break;
      case TransformType.Squared:
        setXTransform(TransformType.Squared);
        setErrorMessageX("");
        break;
      case TransformType.Ln:
        if (schemaItem.range.min <= 0) {
          setErrorMessageX("Error: All numbers must be positive for log transform.");
          setXTransform(TransformType.None);
          return;
        }
        setXTransform(TransformType.Ln);
        setErrorMessageX("");
        break;
      case TransformType.LnPlus1:
        if (schemaItem.range.min <= -1) {
          setErrorMessageX("Error: All numbers must be greater than -1 for ln(x+1) transform.");
          setXTransform(TransformType.None);
          return;
        }
        setXTransform(TransformType.LnPlus1);
        setErrorMessageX("");
        break;
      case TransformType.Log10:
        if (schemaItem.range.min <= 0) {
          setErrorMessageX("Error: All numbers must be positive for log transform.");
          setXTransform(TransformType.None);
          return;
        }
        setXTransform(TransformType.Log10);
        setErrorMessageX("");
        break;
      case TransformType.Log10Plus1:
        if (schemaItem.range.min <= -1) {
          setErrorMessageX("Error: All numbers must be greater than -1 for log10(x+1) transform.");
          setXTransform(TransformType.None);
          return;
        }
        setXTransform(TransformType.Log10Plus1);
        setErrorMessageX("");
        break
      default:
        break;
    }
  }

  function handleYTransform (key: string) {
    const schemaItem = schema[yAxisIdx];
    if (schemaItem.type === DataType.Categorical || schemaItem.type === DataType.DateTime) {
      return;
    }
    switch (key) {
      case TransformType.None:
        setYTransform(TransformType.None);
        setErrorMessageY("");
        break;
      case TransformType.Squared:
        setYTransform(TransformType.Squared);
        setErrorMessageY("");
        break;
      case TransformType.Ln:
        if (schemaItem.range.min <= 0) {
          setErrorMessageY("Error: All numbers must be positive for log transform.");
          setYTransform(TransformType.None);
          return;
        }
        setYTransform(TransformType.Ln);
        setErrorMessageY("");
        break;
      case TransformType.LnPlus1:
        if (schemaItem.range.min <= -1) {
          setErrorMessageY("Error: All numbers must be greater than -1 for ln(x+1) transform.");
          setYTransform(TransformType.None);
          return;
        }
        setYTransform(TransformType.LnPlus1);
        setErrorMessageY("");
        break
      case TransformType.Log10:
        if (schemaItem.range.min <= 0) {
          setErrorMessageY("Error: All numbers must be positive for log transform.");
          setYTransform(TransformType.None);
          return;
        }
        setYTransform(TransformType.Log10);
        setErrorMessageY("");
        break;
      case TransformType.Log10Plus1:
        if (schemaItem.range.min <= -1) {
          setErrorMessageY("Error: All numbers must be greater than -1 for log10(x+1) transform.");
          setYTransform(TransformType.None);
          return;
        }
        setYTransform(TransformType.Log10Plus1);
        setErrorMessageY("");
        break
      default:
        break;
    }
  }

  const handleAddFilter = useCallback((newFilter: Filter) => {
    setFilterState((prev) => {
      const nextFilters = [...prev.filters, newFilter];
      const nextFiltered = filterMatrix(matrix, nextFilters, schema);
      if (nextFiltered[0].length === matrix[0].length) {
        setErrorMessageFilter(`error: filter (${newFilter.schemaKey} ${newFilter.operator} ${newFilter.value}) results in empty rows.`);
        return prev;
      }
      setErrorMessageFilter("");
      return { filters: nextFilters, filteredMatrix: nextFiltered };
    });
  }, [matrix, schema]);

  const handleRemoveFilter = useCallback((index: number) => {
    setFilterState((prev) => {
      const nextFilters = prev.filters.filter((_, i) => i !== index);
      return {
        filters: nextFilters,
        filteredMatrix: filterMatrix(matrix, nextFilters, schema),
      };
    });
  }, [matrix, schema]);

  const xScale = useMemo(() => {
    const xRange = (schema[xAxisIdx] as NumberSchema).range;
    const xOp = transformOps[xTransform];
    return scaleLinear()
      .domain([xOp(xRange.min), xOp(xRange.max)])
      .range([0, boundsWidth]);
  }, [schema, xAxisIdx, xTransform, boundsWidth]);

  const yScale = useMemo(() => {
    const yRange = (schema[yAxisIdx] as NumberSchema).range;
    const yOp = transformOps[yTransform];
    return scaleLinear()
      .domain([yOp(yRange.min), yOp(yRange.max)])
      .range([boundsHeight, 0]);
  }, [schema, yAxisIdx, yTransform, boundsHeight]);

  const rowCount = filteredMatrix.length > 0 ? filteredMatrix[xAxisIdx].length : 0;
  const tooManyRows = rowCount > MAX_ROWS_TO_DISPLAY_FOR_SCATTERPLOT;

  const spatialIndex = useMemo(() => {
    if (filteredMatrix.length === 0 || tooManyRows || boundsWidth <= 0 || boundsHeight <= 0) {
      return null;
    }
    const xCol = filteredMatrix[xAxisIdx];
    const yCol = filteredMatrix[yAxisIdx];
    const xOp = transformOps[xTransform];
    const yOp = transformOps[yTransform];
    const len = xCol.length;
    const xs = new Float32Array(len);
    const ys = new Float32Array(len);

    for (let i = 0; i < len; i++) {
      xs[i] = xScale(xOp(xCol[i] as number));
      ys[i] = yScale(yOp(yCol[i] as number));
    }

    return buildSpatialIndex(xs, ys, boundsWidth, POINT_RADIUS * 2);
  }, [filteredMatrix, tooManyRows, boundsWidth, boundsHeight, xAxisIdx, yAxisIdx, xTransform, yTransform, xScale, yScale]);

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
    ctx.fillStyle = "#3F51B5";
    ctx.globalAlpha = 0.6;

    const { xs, ys } = spatialIndex;
    const len = xs.length;
    for (let i = 0; i < len; i++) {
      const x = xs[i];
      const y = ys[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      ctx.beginPath();
      ctx.arc(x, y, POINT_RADIUS, 0, TWO_PI);
      ctx.fill();
    }
  }, [spatialIndex, boundsWidth, boundsHeight]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!spatialIndex || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const hitIdx = findPointAt(spatialIndex, mx, my, POINT_RADIUS);
    if (hitIdx === hoveredRowRef.current) return;
    hoveredRowRef.current = hitIdx;

    if (hitIdx === -1) {
      setHovered(null);
      return;
    }

    const values = filteredMatrix.map((col) => col[hitIdx]);
    setHovered({
      xPos: spatialIndex.xs[hitIdx],
      yPos: spatialIndex.ys[hitIdx],
      keys,
      values,
    });
  }, [spatialIndex, filteredMatrix, keys]);

  const handleCanvasMouseLeave = useCallback(() => {
    if (hoveredRowRef.current !== -1) {
      hoveredRowRef.current = -1;
      setHovered(null);
    }
  }, []);

  if (filteredMatrix.length === 0) {
    return (
      <>
        <div>No data to display. Consider removing filters.</div>
        {<FilterRemover filters={filters} onRemoveFilter={handleRemoveFilter} />}
      </>
    );
  }

  return (
    <div id='scatterplot' className='mx-auto'>
      {
        tooManyRows ? <TooManyRows rows={rowCount} /> :
        <>
          <div className="relative my-5">
            <svg width={width} height={height}>
              <g
                width={boundsWidth}
                height={boundsHeight}
                transform={`translate(${[MARGIN.left, MARGIN.top].join(",")})`}
              >
                <AxisLeft yScale={yScale} pixelsPerTick={40} width={boundsWidth} />
                <g transform={`translate(0, ${boundsHeight})`}>
                  <AxisBottom
                    xScale={xScale}
                    pixelsPerTick={40}
                    height={boundsHeight}
                  />
                </g>
              </g>
            </svg>
            <canvas
              ref={canvasRef}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              style={{
                width: boundsWidth,
                height: boundsHeight,
                position: "absolute",
                top: MARGIN.top,
                left: MARGIN.left,
                cursor: hovered ? "pointer" : "default",
              }}
            />
            <div
              style={{
                width: boundsWidth,
                height: boundsHeight,
                position: "absolute",
                top: 0,
                left: 0,
                pointerEvents: "none",
                marginLeft: MARGIN.left,
                marginTop: MARGIN.top,
              }}
            >
              <Tooltip interactionData={hovered} boundsHeight={boundsHeight} />
            </div>
          </div>
          <div className='mb-2'>
            <span className='font-semibold text-gray-500 mb-2'>X-Axis</span>
            <span className='ml-5 font-serif font-thin italic'>f(x):</span>
            {
                [
                  TransformType.None,
                  TransformType.Squared,
                  TransformType.Log10,
                  TransformType.Log10Plus1,
                  TransformType.Ln,
                  TransformType.LnPlus1
                ].map((key) => (
                  <button
                    key={key}
                    disabled={[DataType.Categorical, DataType.DateTime].includes(schema[xAxisIdx].type)}
                    className={`
                      border ${xTransform === key ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                      m-1 rounded-md px-2 py-1 text-sm
                      ${xTransform === key ? 'bg-indigo-500' : 'text-indigo-500'}
                      ${xTransform === key ? 'opacity-100' : 'opacity-70'}`
                    }
                    onClick={() => handleXTransform(key)}
                  >
                    {displayTransform(key, "x")}
                  </button>
                )
              )
            }
            <span className="ml-2 text-red-400">{errorMessageX}</span>
          </div>
          <div key='x' className='flex overflow-x-auto'>
              {
                keys.map((key: string, idx: number ) =>
                  <button
                      key={key}
                      disabled={[DataType.Categorical, DataType.DateTime].includes(schema[idx].type)}
                      className={`
                        border ${idx === xAxisIdx ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                        m-1 rounded-md px-2 py-1 text-sm
                        ${idx === xAxisIdx ? 'bg-indigo-500' : 'text-indigo-500'}
                        ${idx === xAxisIdx ? 'opacity-100' : 'opacity-70'}
                        ${
                          [DataType.Categorical, DataType.DateTime].includes(schema[idx].type) ?
                          'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50' : ''
                        }
                        h-8 whitespace-nowrap text-ellipsis`
                      }
                      onClick={() => {
                          setXAxisIdx(idx)
                          setXTransform(TransformType.None)
                        }
                    }
                  >
                    {key}
                  </button>
                )
              }
          </div>
          <div className="border-t my-2"></div>
          <div className='mb-2'>
            <span className='font-semibold text-gray-500 mb-2'>Y-Axis</span>
            <span className='ml-5 font-serif font-thin italic'>f(y):</span>
            {
                [
                  TransformType.None,
                  TransformType.Squared,
                  TransformType.Log10,
                  TransformType.Log10Plus1,
                  TransformType.Ln,
                  TransformType.LnPlus1
                ].map((key) => (
                  <button
                    key={key}
                    disabled={[DataType.Categorical, DataType.DateTime].includes(schema[yAxisIdx].type)}
                    className={`
                      border ${yTransform === key ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                      m-1 rounded-md px-2 py-1 text-sm
                      ${yTransform === key ? 'bg-indigo-500' : 'text-indigo-500'}
                      ${yTransform === key ? 'opacity-100' : 'opacity-70'}`
                    }
                    onClick={() => handleYTransform(key)}
                  >
                    {displayTransform(key, "y")}
                  </button>
                )
              )
            }
            <span className="ml-2 text-red-400">{errorMessageY}</span>
          </div>
          <div className="flex overflow-x-auto" key='y'>
            {
              keys.map((key: string, idx: number ) =>
                <button
                  key={key}
                  disabled={[DataType.Categorical, DataType.DateTime].includes(schema[idx].type)}
                  className={`
                    border ${idx === yAxisIdx ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                    m-1 rounded-md px-2 py-1 text-sm
                    ${idx === yAxisIdx ? 'bg-indigo-500' : 'text-indigo-500'}
                    ${idx === yAxisIdx ? 'opacity-100' : 'opacity-70'}
                    ${
                      [DataType.Categorical, DataType.DateTime].includes(schema[idx].type) ?
                      'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50' : ''
                    }
                    h-8 whitespace-nowrap text-ellipsis`
                  }
                  onClick={() => {
                    setYAxisIdx(idx)
                    setYTransform(TransformType.None)
                  }}
                >
                  {key}
                </button>
              )
            }
          </div>
          <div className="border-t my-2"></div>
          <div>
            <div className='mb-2'><span className='font-semibold text-gray-500 mb-2'>Filters</span></div>
              <FilterSelector schema={schema} onFilterChange={handleAddFilter} />
              {errorMessageFilter.length > 0 && <div className="text-red-400"><span>{errorMessageFilter}</span></div>}
            <div className='mt-2 mb-2 flex overflow-x-auto'>
              <FilterRemover filters={filters} onRemoveFilter={handleRemoveFilter} />
            </div>
          </div>
        </>
      }
    </div>
  );
};
