import { useMemo, useRef, useState, useEffect } from 'react';
import { scaleTime, scaleLinear } from "d3-scale";
import { select } from "d3-selection";
import { axisBottom, axisLeft } from "d3-axis";
import { bisector } from "d3-array";
import { line } from "d3-shape";
import { pointer } from "d3-selection";
import { curveMonotoneX } from "d3-shape";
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
  const lineRef = useRef<SVGSVGElement>(null);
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

  const boundsWidth = width - MARGIN.left - MARGIN.right;
  const boundsHeight = height - MARGIN.top - MARGIN.bottom;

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

  const hoverStateRef = useRef<{
    data: SeriesPoint[];
    xScale: ReturnType<typeof scaleTime<number, number>> | null;
    yScale: ReturnType<typeof scaleLinear<number, number>> | null;
    lastPoint: SeriesPoint | null;
  }>({
    data: [],
    xScale: null,
    yScale: null,
    lastPoint: null,
  });

  // Build persistent SVG groups and interaction listeners once per chart resize
  useEffect(() => {
    if (!lineRef.current || boundsWidth <= 0 || boundsHeight <= 0) return;

    const svg = select(lineRef.current);
    svg.selectAll('*').remove();

    const plot = svg
      .append('g')
      .attr('class', 'plot-root')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    plot
      .append('g')
      .attr('class', 'x-axis')
      .attr('transform', `translate(0, ${boundsHeight})`);

    plot.append('g').attr('class', 'y-axis');

    plot
      .append('path')
      .attr('class', 'series-line')
      .attr('fill', 'none')
      .attr('stroke', '#3F51B5')
      .attr('stroke-width', 2);

    const interactionLayer = plot
      .append('rect')
      .attr('class', 'interaction-layer')
      .attr('width', boundsWidth)
      .attr('height', boundsHeight)
      .attr('fill', 'none')
      .attr('pointer-events', 'all');

    const verticalLine = plot
      .append('line')
      .attr('class', 'vertical-guide')
      .attr('stroke', 'grey')
      .attr('stroke-dasharray', '4')
      .attr('stroke-width', 2)
      .attr('y1', 0)
      .attr('y2', boundsHeight)
      .style('display', 'none');

    const bisect = bisector((d: SeriesPoint) => d.time).left;

    interactionLayer
      .on('mousemove', (event: MouseEvent) => {
        const state = hoverStateRef.current;
        const { data, xScale, yScale } = state;
        if (data.length === 0 || !xScale || !yScale) return;

        const [mouseX] = pointer(event, interactionLayer.node()!);
        const x0Time = xScale.invert(mouseX).getTime();
        const index = bisect(data, x0Time, 1);
        const d0 = data[index - 1];
        const d1 = data[index];
        const closestPoint =
          d0 && d1
            ? x0Time - d0.time <= d1.time - x0Time
              ? d0
              : d1
            : d0 || d1;

        if (closestPoint && closestPoint !== state.lastPoint) {
          state.lastPoint = closestPoint;
          const xCoord = xScale(closestPoint.x);
          setHovered({
            xValue: closestPoint.x,
            xPos: xCoord + MARGIN.left,
            yValue: closestPoint.y,
            yPos: yScale(closestPoint.y) + MARGIN.top,
          });
          verticalLine
            .style('display', null)
            .attr('x1', xCoord)
            .attr('x2', xCoord);
        }
      })
      .on('mouseout', () => {
        hoverStateRef.current.lastPoint = null;
        verticalLine.style('display', 'none');
        setHovered(null);
      });
  }, [boundsWidth, boundsHeight]);

  // Update axes and path in-place on data or domain changes (zero DOM teardown)
  useEffect(() => {
    if (!lineRef.current || boundsWidth <= 0 || boundsHeight <= 0) return;

    const minTime = xDomain[0].getTime();
    const maxTime = xDomain[1].getTime();
    const startIdx = lowerBound(sortedData, minTime);
    const endIdx = upperBound(sortedData, maxTime);
    const data = sortedData.slice(startIdx, endIdx);

    const xScale = scaleTime()
      .domain(xDomain)
      .range([0, boundsWidth]);

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < data.length; i++) {
      const y = data[i].y;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
    const yDomain: [number, number] = data.length > 0 ? [yMin, yMax] : [0, 1];

    const yScale = scaleLinear()
      .domain(yDomain)
      .range([boundsHeight, 0]);

    hoverStateRef.current.data = data;
    hoverStateRef.current.xScale = xScale;
    hoverStateRef.current.yScale = yScale;
    hoverStateRef.current.lastPoint = null;

    const svg = select(lineRef.current);
    svg.select<SVGGElement>('.x-axis').call(axisBottom(xScale));
    svg.select<SVGGElement>('.y-axis').call(axisLeft(yScale));

    const pathData = decimateForPath(data, Math.max(1000, Math.ceil(boundsWidth)));
    const lineGenerator = line<SeriesPoint>()
      .x(d => xScale(d.x))
      .y(d => yScale(d.y))
      .curve(curveMonotoneX);

    svg.select<SVGPathElement>('.series-line').attr('d', lineGenerator(pathData) ?? '');
  }, [sortedData, xDomain, boundsWidth, boundsHeight]);
    
  return (
    <div id='Lineplot' className='mx-auto'>
      <div className="relative my-5">
        <svg ref={lineRef} width={width} height={height} />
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
