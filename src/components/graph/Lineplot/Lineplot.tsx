import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createLinearScale, generateMonotoneXPath, generateTimeTicks } from '@/utils/scales';
import {
  DataType,
  Dataset,
  DateTimeSchema,
  NumberSchema,
  Value,
  parseDateTimeToUnixMs,
} from '@/schema';
import { DateTimeRangeSelector } from '@/components/query';
import { ColumnSelector } from '@/components/ui';
import { ChartTooltip, NumericAxisLeft, TimeAxisBottom, TooltipRow } from '../shared';

interface LineplotProps {
  width: number;
  height: number;
  dataset: Dataset;
}

type SortedTimeIndex = {
  times: Float64Array;
  order: Int32Array;
};

type HoveredLinePoint = {
  xPos: number;
  yPos: number;
  time: number;
  yValue: number;
};

const MARGIN = { top: 30, right: 35, bottom: 30, left: 40 };

const timeIndexCache = new WeakMap<Value[][], Map<number, SortedTimeIndex>>();

export function getSortedTimeIndex(matrix: Value[][], xAxisIdx: number): SortedTimeIndex {
  let byCol = timeIndexCache.get(matrix);
  if (!byCol) {
    byCol = new Map();
    timeIndexCache.set(matrix, byCol);
  }
  const cached = byCol.get(xAxisIdx);
  if (cached) return cached;

  const xCol = matrix[xAxisIdx];
  const len = xCol.length;
  const parsedCache = new Map<Value, number>();
  const rawTimes = new Float64Array(len);
  const validIndices: number[] = [];

  for (let i = 0; i < len; i++) {
    const v = xCol[i];
    let t = parsedCache.get(v);
    if (t === undefined) {
      t = parseDateTimeToUnixMs(v);
      parsedCache.set(v, t);
    }
    if (!Number.isNaN(t)) {
      rawTimes[i] = t;
      validIndices.push(i);
    }
  }

  validIndices.sort((a, b) => rawTimes[a] - rawTimes[b]);
  const n = validIndices.length;
  const times = new Float64Array(n);
  const order = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const row = validIndices[i];
    order[i] = row;
    times[i] = rawTimes[row];
  }

  const result: SortedTimeIndex = { times, order };
  byCol.set(xAxisIdx, result);
  return result;
}

function lowerBound(arr: Float64Array, target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function upperBound(arr: Float64Array, target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Min-max bucket decimation for dense SVG line paths.
 */
function decimateRange(
  times: Float64Array,
  ys: Float64Array,
  startIdx: number,
  endIdx: number,
  maxBuckets: number,
  xScale: (v: number) => number,
  yScale: (v: number) => number
): { x: number; y: number }[] {
  const n = endIdx - startIdx;
  if (n <= 0) return [];

  if (n <= maxBuckets * 2 || maxBuckets <= 0) {
    const pts = new Array<{ x: number; y: number }>(n);
    for (let i = 0; i < n; i++) {
      const k = startIdx + i;
      pts[i] = { x: xScale(times[k]), y: yScale(ys[k]) };
    }
    return pts;
  }

  const result: { x: number; y: number }[] = [
    { x: xScale(times[startIdx]), y: yScale(ys[startIdx]) },
  ];
  const bucketSize = (n - 2) / maxBuckets;

  for (let b = 0; b < maxBuckets; b++) {
    const bStart = startIdx + 1 + Math.floor(b * bucketSize);
    const bEnd = Math.min(endIdx - 1, startIdx + 1 + Math.floor((b + 1) * bucketSize));
    if (bStart >= bEnd) continue;

    let minY = ys[bStart];
    let maxY = ys[bStart];
    let minIdx = bStart;
    let maxIdx = bStart;

    for (let i = bStart + 1; i < bEnd; i++) {
      const y = ys[i];
      if (y < minY) {
        minY = y;
        minIdx = i;
      }
      if (y > maxY) {
        maxY = y;
        maxIdx = i;
      }
    }

    if (minIdx === maxIdx) {
      result.push({ x: xScale(times[minIdx]), y: yScale(minY) });
    } else if (minIdx < maxIdx) {
      result.push(
        { x: xScale(times[minIdx]), y: yScale(minY) },
        { x: xScale(times[maxIdx]), y: yScale(maxY) }
      );
    } else {
      result.push(
        { x: xScale(times[maxIdx]), y: yScale(maxY) },
        { x: xScale(times[minIdx]), y: yScale(minY) }
      );
    }
  }

  const last = endIdx - 1;
  result.push({ x: xScale(times[last]), y: yScale(ys[last]) });
  return result;
}

export const Lineplot = ({ width, height, dataset }: LineplotProps) => {
  const { matrix, schema, keys } = dataset;
  const interactionRef = useRef<SVGRectElement | null>(null);
  const interactionRectRef = useRef<DOMRect | null>(null);
  const lastHoveredIdxRef = useRef<number>(-1);

  const dateTimeSchema = useMemo(
    () => schema.filter((item) => item.type === DataType.DateTime) as DateTimeSchema[],
    [schema]
  );
  const numberSchema = useMemo(
    () => schema.filter((item) => item.type === DataType.Number) as NumberSchema[],
    [schema]
  );

  const [hovered, setHovered] = useState<HoveredLinePoint | null>(null);
  const [xAxisIdx, setXAxisIdx] = useState(dateTimeSchema[0].index);
  const [yAxisIdx, setYAxisIdx] = useState(numberSchema[0].index);

  const boundsWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);

  useEffect(() => {
    interactionRectRef.current = null;
  }, [boundsWidth, boundsHeight]);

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

  // Memoized per (matrix, xAxisIdx) — switching Y-axis never re-parses dates or re-sorts
  const sortedTimeIndex = useMemo(
    () => getSortedTimeIndex(matrix, xAxisIdx),
    [matrix, xAxisIdx]
  );

  const sortedSeries = useMemo(() => {
    const { times, order } = sortedTimeIndex;
    const yCol = matrix[yAxisIdx];
    const n = order.length;
    const outTimes = new Float64Array(n);
    const outYs = new Float64Array(n);
    let count = 0;

    for (let i = 0; i < n; i++) {
      const y = yCol[order[i]];
      if (typeof y !== 'number' || Number.isNaN(y)) continue;
      outTimes[count] = times[i];
      outYs[count] = y;
      count++;
    }

    return {
      times: count === n ? outTimes : outTimes.subarray(0, count),
      ys: count === n ? outYs : outYs.subarray(0, count),
    };
  }, [sortedTimeIndex, matrix, yAxisIdx]);

  const { startIdx, endIdx, xScale, yScale, pathD, xTicks } = useMemo(() => {
    const minTime = xDomain[0].getTime();
    const maxTime = xDomain[1].getTime();
    const sIdx = lowerBound(sortedSeries.times, minTime);
    const eIdx = upperBound(sortedSeries.times, maxTime);

    const xs = createLinearScale([minTime, maxTime], [0, boundsWidth]);

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = sIdx; i < eIdx; i++) {
      const y = sortedSeries.ys[i];
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
    const yDomain: [number, number] = eIdx > sIdx ? [yMin, yMax] : [0, 1];
    const ys = createLinearScale(yDomain, [boundsHeight, 0]);

    const projected = decimateRange(
      sortedSeries.times,
      sortedSeries.ys,
      sIdx,
      eIdx,
      Math.max(1000, Math.ceil(boundsWidth)),
      xs,
      ys
    );
    const d = generateMonotoneXPath(projected);

    const xTickCount = Math.max(2, Math.floor(boundsWidth / 110));
    const xt = generateTimeTicks(minTime, maxTime, xTickCount).map((t) => ({
      time: t.time,
      label: t.label,
      offset: xs(t.time),
    }));

    return { startIdx: sIdx, endIdx: eIdx, xScale: xs, yScale: ys, pathD: d, xTicks: xt };
  }, [sortedSeries, xDomain, boundsWidth, boundsHeight]);

  const handleMouseEnter = useCallback(() => {
    if (interactionRef.current) {
      interactionRectRef.current = interactionRef.current.getBoundingClientRect();
    }
  }, []);

  const handleMouseMove = useCallback(
    (event: React.MouseEvent<SVGRectElement>) => {
      if (endIdx <= startIdx || !interactionRef.current) return;
      const rect = interactionRectRef.current ?? interactionRef.current.getBoundingClientRect();
      interactionRectRef.current = rect;
      const mouseX = event.clientX - rect.left;
      const x0Time = xScale.invert(mouseX);

      const { times, ys } = sortedSeries;
      let idx = lowerBound(times, x0Time);
      if (idx < startIdx) idx = startIdx;
      if (idx >= endIdx) idx = endIdx - 1;

      const prevIdx = idx > startIdx ? idx - 1 : idx;
      const closestIdx =
        x0Time - times[prevIdx] <= times[idx] - x0Time ? prevIdx : idx;

      if (closestIdx !== lastHoveredIdxRef.current) {
        lastHoveredIdxRef.current = closestIdx;
        const time = times[closestIdx];
        const yVal = ys[closestIdx];
        setHovered({
          time,
          xPos: xScale(time) + MARGIN.left,
          yValue: yVal,
          yPos: yScale(yVal) + MARGIN.top,
        });
      }
    },
    [sortedSeries, startIdx, endIdx, xScale, yScale]
  );

  const handleMouseLeave = useCallback(() => {
    interactionRectRef.current = null;
    if (lastHoveredIdxRef.current !== -1) {
      lastHoveredIdxRef.current = -1;
      setHovered(null);
    }
  }, []);

  return (
    <div id="Lineplot" className="mx-auto">
      <div className="relative my-5">
        <svg width={width} height={height}>
          <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
            <g transform={`translate(0,${boundsHeight})`}>
              <TimeAxisBottom ticks={xTicks} width={boundsWidth} />
            </g>
            <NumericAxisLeft scale={yScale} height={boundsHeight} />
            <path fill="none" stroke="#3F51B5" strokeWidth={2} d={pathD} />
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
            <rect
              ref={interactionRef}
              width={boundsWidth}
              height={boundsHeight}
              fill="none"
              pointerEvents="all"
              onMouseEnter={handleMouseEnter}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
            />
          </g>
        </svg>
        {hovered && (
          <ChartTooltip left={hovered.xPos} top={hovered.yPos} className="border border-black">
            <TooltipRow label="x" value={new Date(hovered.time).toLocaleString()} />
            <TooltipRow label="y" value={hovered.yValue.toFixed(2)} />
          </ChartTooltip>
        )}
        <div className="mb-2">
          <span className="text-gray-500 text-sm font-semibold">Time Range Filter</span>
          <DateTimeRangeSelector key={xAxisIdx} domain={rangeDomain} onChange={setXDomain} />
          <hr className="border-t my-2" />
          <div className="text-gray-500 mb-2 text-sm">
            <span className="font-semibold">X-Axis</span>
            <span> (DateTime)</span>
          </div>
          <ColumnSelector
            keys={keys}
            isActive={(idx) => idx === xAxisIdx}
            isHidden={(idx) => schema[idx].type !== DataType.DateTime}
            onSelect={setXAxisIdx}
          />
        </div>
        <div className="border-t my-2" />
        <div className="mb-2">
          <div className="text-gray-500 mb-2 text-sm">
            <span className="font-semibold">Y-Axis</span>
            <span> (Numerical)</span>
          </div>
          <ColumnSelector
            keys={keys}
            isActive={(idx) => idx === yAxisIdx}
            isDisabled={(idx) => schema[idx].type !== DataType.Number}
            onSelect={setYAxisIdx}
          />
        </div>
      </div>
    </div>
  );
};
