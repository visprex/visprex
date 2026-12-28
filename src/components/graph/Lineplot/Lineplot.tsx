import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createLinearScale,
  generateMonotoneXPath,
  generateTimeTicks,
} from "@/utils/scales";
import { convertNumberNotation } from "@/utils/notation";
import { Schema, NumberSchema, DateTimeSchema, DataType, Value } from "@/schema";
import { Tooltip, InteractionData } from './Tooltip';
import { DateTimeRangeSelector } from '@/components/query';

interface LineplotProps {
  width: number;
  height: number;
  matrix: Value[][];
  schema: Schema[];
  keys: string[];
}

type SeriesPoint = {
  x: Date;
  time: number;
  y: number;
};

const MARGIN = { top: 30, right: 35, bottom: 30, left: 40 };

function lowerBound(arr: SeriesPoint[], target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].time < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function upperBound(arr: SeriesPoint[], target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].time <= target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Min-max bucket decimation for very dense SVG line paths.
 * Preserves peaks, troughs, and visual fidelity while capping SVG path complexity.
 */
function decimateForPath(data: SeriesPoint[], maxBuckets: number): SeriesPoint[] {
  const n = data.length;
  if (n <= maxBuckets * 2 || maxBuckets <= 0) {
    return data;
  }

  const result: SeriesPoint[] = [data[0]];
  const bucketSize = (n - 2) / maxBuckets;

  for (let b = 0; b < maxBuckets; b++) {
    const start = 1 + Math.floor(b * bucketSize);
    const end = Math.min(n - 1, 1 + Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;

    let minPt = data[start];
    let maxPt = data[start];
    let minIdx = start;
    let maxIdx = start;

    for (let i = start + 1; i < end; i++) {
      const pt = data[i];
      if (pt.y < minPt.y) {
        minPt = pt;
        minIdx = i;
      }
      if (pt.y > maxPt.y) {
        maxPt = pt;
        maxIdx = i;
      }
    }

    if (minIdx === maxIdx) {
      result.push(minPt);
    } else if (minIdx < maxIdx) {
      result.push(minPt, maxPt);
    } else {
      result.push(maxPt, minPt);
    }
  }

  result.push(data[n - 1]);
  return result;
}

export const Lineplot = ({ width, height, matrix, schema, keys }: LineplotProps) => {
  const interactionRef = useRef<SVGRectElement | null>(null);
  const lastHoveredPointRef = useRef<SeriesPoint | null>(null);

  const dateTimeSchema = useMemo(
    () => schema.filter((schemaItem) => schemaItem.type === DataType.DateTime) as DateTimeSchema[],
    [schema]
  );
  const numberSchema = useMemo(
    () => schema.filter((schemaItem) => schemaItem.type === DataType.Number) as NumberSchema[],
    [schema]
  );

  const [hovered, setHovered] = useState<InteractionData | null>(null);
  const [xAxisIdx, setXAxisIdx] = useState(dateTimeSchema[0].index);
  const [yAxisIdx, setYAxisIdx] = useState(numberSchema[0].index);

  const boundsWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);

  const xSchemaRange = (schema[xAxisIdx] as DateTimeSchema).range;
  const rangeDomain = useMemo(
    () => ({ min: xSchemaRange.minUnix, max: xSchemaRange.maxUnix }),
    [xSchemaRange.minUnix, xSchemaRange.maxUnix]
  );

  const [xDomain, setXDomain] = useState<Date[]>(() => [
    new Date(xSchemaRange.minUnix),
    new Date(xSchemaRange.maxUnix),
  ]);

  useEffect(() => {
    setXDomain([new Date(xSchemaRange.minUnix), new Date(xSchemaRange.maxUnix)]);
  }, [xSchemaRange.minUnix, xSchemaRange.maxUnix]);

  const sortedData = useMemo(() => {
    const xCol = matrix[xAxisIdx];
    const yCol = matrix[yAxisIdx];
    const len = xCol.length;
    const points: SeriesPoint[] = [];

    for (let i = 0; i < len; i++) {
      const y = yCol[i];
      if (typeof y !== 'number') continue;
      const x = new Date(xCol[i] as string);
      const time = x.getTime();
      if (Number.isNaN(time)) continue;
      points.push({ x, time, y });
    }

    points.sort((p1, p2) => p1.time - p2.time);
    return points;
  }, [matrix, xAxisIdx, yAxisIdx]);

  const { visibleData, xScale, yScale, pathD, xTicks, yTicks } = useMemo(() => {
    const minTime = xDomain[0].getTime();
    const maxTime = xDomain[1].getTime();
    const startIdx = lowerBound(sortedData, minTime);
    const endIdx = upperBound(sortedData, maxTime);
    const sliced = sortedData.slice(startIdx, endIdx);

    const xs = createLinearScale([minTime, maxTime], [0, boundsWidth]);

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < sliced.length; i++) {
      const y = sliced[i].y;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
    const yDomain: [number, number] = sliced.length > 0 ? [yMin, yMax] : [0, 1];
    const ys = createLinearScale(yDomain, [boundsHeight, 0]);

    const decimated = decimateForPath(sliced, Math.max(1000, Math.ceil(boundsWidth)));
    const projected = decimated.map((pt) => ({ x: xs(pt.time), y: ys(pt.y) }));
    const d = generateMonotoneXPath(projected);

    const xTickCount = Math.max(2, Math.floor(boundsWidth / 110));
    const xt = generateTimeTicks(minTime, maxTime, xTickCount).map((t) => ({
      time: t.time,
      label: t.label,
      offset: xs(t.time),
    }));

    const yTickCount = Math.max(2, Math.floor(boundsHeight / 40));
    const yt = ys.ticks(yTickCount).map((v) => ({
      value: v,
      offset: ys(v),
    }));

    return {
      visibleData: sliced,
      xScale: xs,
      yScale: ys,
      pathD: d,
      xTicks: xt,
      yTicks: yt,
    };
  }, [sortedData, xDomain, boundsWidth, boundsHeight]);

  const handleMouseMove = useCallback((event: React.MouseEvent<SVGRectElement>) => {
    if (visibleData.length === 0 || !interactionRef.current) return;
    const rect = interactionRef.current.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const x0Time = xScale.invert(mouseX);
    const index = Math.max(1, lowerBound(visibleData, x0Time));
    const d0 = visibleData[index - 1];
    const d1 = visibleData[index];
    const closestPoint =
      d0 && d1
        ? x0Time - d0.time <= d1.time - x0Time
          ? d0
          : d1
        : d0 || d1;

    if (closestPoint && closestPoint !== lastHoveredPointRef.current) {
      lastHoveredPointRef.current = closestPoint;
      const xCoord = xScale(closestPoint.time);
      setHovered({
        xValue: closestPoint.x,
        xPos: xCoord + MARGIN.left,
        yValue: closestPoint.y,
        yPos: yScale(closestPoint.y) + MARGIN.top,
      });
    }
  }, [visibleData, xScale, yScale]);

  const handleMouseLeave = useCallback(() => {
    if (lastHoveredPointRef.current !== null) {
      lastHoveredPointRef.current = null;
      setHovered(null);
    }
  }, []);

  return (
    <div id='Lineplot' className='mx-auto'>
      <div className="relative my-5">
        <svg width={width} height={height}>
          <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
            {/* X-axis */}
            <g transform={`translate(0,${boundsHeight})`} fontSize="10px" fill="currentColor">
              <line x1={0} x2={boundsWidth} y1={0} y2={0} stroke="currentColor" />
              {xTicks.map((tick) => (
                <g key={tick.time} transform={`translate(${tick.offset},0)`}>
                  <line y2={6} stroke="currentColor" />
                  <text y={9} dy=".71em" textAnchor="middle">
                    {tick.label}
                  </text>
                </g>
              ))}
            </g>
            {/* Y-axis */}
            <g fontSize="10px" fill="currentColor">
              <line x1={0} x2={0} y1={0} y2={boundsHeight} stroke="currentColor" />
              {yTicks.map((tick) => (
                <g key={tick.value} transform={`translate(0,${tick.offset})`}>
                  <line x2={-6} stroke="currentColor" />
                  <text x={-9} dy=".32em" textAnchor="end">
                    {convertNumberNotation(Number(tick.value.toPrecision(6)))}
                  </text>
                </g>
              ))}
            </g>
            {/* Series line */}
            <path fill="none" stroke="#3F51B5" strokeWidth={2} d={pathD} />
            {/* Vertical hover guide */}
            {hovered && (
              <line
                stroke="grey"
                strokeDasharray="4"
                strokeWidth={2}
                y1={0}
                y2={boundsHeight}
                x1={hovered.xPos - MARGIN.left}
                x2={hovered.xPos - MARGIN.left}
                pointerEvents="none"
              />
            )}
            {/* Interaction hit layer */}
            <rect
              ref={interactionRef}
              width={boundsWidth}
              height={boundsHeight}
              fill="none"
              pointerEvents="all"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
            />
          </g>
        </svg>
        {hovered && (
          <Tooltip
            interactionData={hovered}
          />
        )}
        <div className='mb-2'>
          <span className='text-gray-500 text-sm font-semibold'>Time Range Filter</span>
            <DateTimeRangeSelector
              key={xAxisIdx}
              domain={rangeDomain}
              onChange={setXDomain}
            />
          <hr className='border-t my-2' />
          <div className='text-gray-500 mb-2 text-sm'>
            <span className='font-semibold'>X-Axis</span><span> (DateTime)</span>
          </div>
          <div key='x' className='flex overflow-x-auto'>
            {keys.map((key: string, idx: number) =>
              <button
                key={key}
                className={`
                  border ${idx === xAxisIdx ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                  m-1 rounded-md px-2 py-1 text-sm h-8 whitespace-nowrap text-ellipsis
                  ${idx === xAxisIdx ? 'opacity-100' : 'opacity-70'}`
                }
                hidden={[DataType.Categorical, DataType.Number].includes(schema[idx].type)}
                onClick={() => setXAxisIdx(idx)}
              >
                {key}
              </button>
            )}
          </div>
        </div>
        <div className="border-t my-2"></div>
        <div className='mb-2'>
          <div className='text-gray-500 mb-2 text-sm'>
            <span className='font-semibold'>Y-Axis</span><span> (Numerical)</span>
          </div>
          <div key='y' className="flex overflow-x-auto">
            {keys.map((key: string, idx: number) =>
              <button
                key={key}
                className={`
                  border ${idx === yAxisIdx ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                  m-1 rounded-md px-2 py-1 text-sm
                  ${idx === yAxisIdx ? 'opacity-100' : 'opacity-70'}
                  ${[DataType.Categorical, DataType.DateTime].includes(schema[idx].type) ? 'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50' : ''}
                  h-8 whitespace-nowrap text-ellipsis`}
                disabled={[DataType.Categorical, DataType.DateTime].includes(schema[idx].type)}
                onClick={() => setYAxisIdx(idx)}
              >
                {key}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
