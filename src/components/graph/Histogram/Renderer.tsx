import { memo, useMemo } from "react";
import {
  computeHistogramBins,
  createBandScale,
  createLinearScale,
  type HistogramBin,
} from "@/utils/scales";
import { convertNumberNotation } from "@/utils/notation";

import { Rectangle } from "./Rectangle";
import { DataType } from "@/schema";

const MARGIN = { top: 30, right: 35, bottom: 40, left: 35 };
const BUCKET_PADDING = 2;
const BUCKET_NUMBER = 40;
const MAX_UNIQUE_CATEGORICAL_BINS = 100;

type RendererProps = {
  width: number;
  height: number;
  domain: [number, number];
  data: number[] | {[key: string]:number};
  dataType: DataType;
};

export const Renderer = memo(({ width, height, domain, data, dataType }: RendererProps) => {
  const boundsWidth = Math.max(0, width - MARGIN.right - MARGIN.left);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);
  const isDiscrete = dataType === DataType.Categorical || dataType === DataType.DateTime;

  const discreteKeys = useMemo(
    () => (isDiscrete ? Object.keys(data) : []),
    [isDiscrete, data]
  );
  const tooManyUniqueValues = isDiscrete && discreteKeys.length > MAX_UNIQUE_CATEGORICAL_BINS;

  const xLabelScale = useMemo(() => {
    if (!isDiscrete || tooManyUniqueValues) {
      return createBandScale([], [0, boundsWidth], 0.2);
    }
    return createBandScale(discreteKeys, [0, boundsWidth], 0.2);
  }, [isDiscrete, tooManyUniqueValues, discreteKeys, boundsWidth]);

  const xScale = useMemo(
    () => createLinearScale(domain, [10, boundsWidth]),
    [domain, boundsWidth]
  );

  const buckets: HistogramBin[] = useMemo(() => {
    if (tooManyUniqueValues) {
      return [];
    }
    if (isDiscrete) {
      const record = data as Record<string, number>;
      return discreteKeys.map((key, index) => ({
        x0: index,
        x1: index + 1,
        length: record[key],
      }));
    }
    return computeHistogramBins(data as number[], domain, xScale.ticks(BUCKET_NUMBER));
  }, [tooManyUniqueValues, isDiscrete, data, discreteKeys, xScale, domain]);

  const yScale = useMemo(() => {
    let max = 0;
    for (let i = 0; i < buckets.length; i++) {
      const len = buckets[i]?.length ?? 0;
      if (len > max) max = len;
    }
    return createLinearScale([0, max], [boundsHeight, 0]).nice();
  }, [buckets, boundsHeight]);

  const xTicks = useMemo(() => {
    if (tooManyUniqueValues) return [];
    if (isDiscrete) {
      const halfBw = xLabelScale.bandwidth() / 2;
      return discreteKeys.map((label) => ({
        key: label,
        label,
        offset: (xLabelScale(label) ?? 0) + halfBw,
      }));
    }
    const tickCount = Math.max(2, Math.floor(boundsWidth / 80));
    return xScale.ticks(tickCount).map((v) => ({
      key: String(v),
      label: convertNumberNotation(Number(v.toPrecision(6))),
      offset: xScale(v),
    }));
  }, [tooManyUniqueValues, isDiscrete, discreteKeys, xLabelScale, xScale, boundsWidth]);

  const yTicks = useMemo(() => {
    if (tooManyUniqueValues) return [];
    const tickCount = Math.max(2, Math.floor(boundsHeight / 40));
    return yScale.ticks(tickCount).map((v) => ({
      value: v,
      offset: yScale(v),
    }));
  }, [tooManyUniqueValues, yScale, boundsHeight]);

  const rotateDiscreteLabels = isDiscrete && discreteKeys.length > 10;

  const rectangles = useMemo(() => {
    if (tooManyUniqueValues) {
      return null;
    }
    return buckets.map((bucket, i) => {
      const { x0, x1 } = bucket;
      return (
        <Rectangle
          key={i}
          x={xScale(x0) + BUCKET_PADDING / 2}
          width={Math.max(xScale(x1) - xScale(x0) - BUCKET_PADDING, 0)}
          y={yScale(bucket.length)}
          height={Math.max(boundsHeight - yScale(bucket.length), 0)}
        />
      );
    });
  }, [tooManyUniqueValues, buckets, xScale, yScale, boundsHeight]);

  return (
    tooManyUniqueValues ?
      <svg width={width} height={height}>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          <text
            x={boundsWidth / 2}
            y={boundsHeight / 2}
            textAnchor="middle"
            alignmentBaseline="middle"
            fontSize="16px"
            fill="gray"
          >
            Unable to display all the histogram bins. There are {discreteKeys.length} unique values.
          </text>
        </g>
      </svg>
    :
      <svg width={width} height={height}>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          {rectangles}
          {/* X-axis */}
          <g transform={`translate(0,${boundsHeight})`} fontSize="10px" fill="currentColor">
            <line x1={isDiscrete ? 0 : 10} x2={boundsWidth} y1={0} y2={0} stroke="currentColor" />
            {xTicks.map((tick) => (
              <g key={tick.key} transform={`translate(${tick.offset},0)`}>
                <line y2={6} stroke="currentColor" />
                <text
                  y={9}
                  dy={rotateDiscreteLabels ? ".15em" : ".71em"}
                  dx={rotateDiscreteLabels ? "-.8em" : undefined}
                  textAnchor={rotateDiscreteLabels ? "end" : "middle"}
                  transform={rotateDiscreteLabels ? "rotate(-20)" : undefined}
                  fontSize={rotateDiscreteLabels ? "9px" : "10px"}
                >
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
        </g>
      </svg>
  );
});
Renderer.displayName = "HistogramRenderer";
