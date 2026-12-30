import { memo, useMemo } from "react";
import {
  computeHistogramBins,
  createBandScale,
  createLinearScale,
  generateTicks,
  type HistogramBin,
} from "@/utils/scales";
import { DataType } from "@/schema";
import { DiscreteAxisBottom, NumericAxisBottom, NumericAxisLeft } from "../shared";
import { Rectangle } from "./Rectangle";

const MARGIN = { top: 30, right: 35, bottom: 40, left: 35 };
const BUCKET_PADDING = 2;
const BUCKET_NUMBER = 40;
const MAX_UNIQUE_CATEGORICAL_BINS = 100;

type RendererProps = {
  width: number;
  height: number;
  domain: [number, number];
  data: number[] | { [key: string]: number };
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

  // Decoupled from boundsWidth / xScale so resizing the window never re-bins data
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
    return computeHistogramBins(
      data as number[],
      domain,
      generateTicks(domain[0], domain[1], BUCKET_NUMBER)
    );
  }, [tooManyUniqueValues, isDiscrete, data, discreteKeys, domain]);

  const yScale = useMemo(() => {
    let max = 0;
    for (let i = 0; i < buckets.length; i++) {
      const len = buckets[i]?.length ?? 0;
      if (len > max) max = len;
    }
    return createLinearScale([0, max], [boundsHeight, 0]).nice();
  }, [buckets, boundsHeight]);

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

  return tooManyUniqueValues ? (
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
  ) : (
    <svg width={width} height={height}>
      <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
        {rectangles}
        <g transform={`translate(0,${boundsHeight})`}>
          {isDiscrete ? (
            <DiscreteAxisBottom
              scale={xLabelScale}
              labels={discreteKeys}
              width={boundsWidth}
              rotate={discreteKeys.length > 10}
            />
          ) : (
            <NumericAxisBottom scale={xScale} width={boundsWidth} startX={10} />
          )}
        </g>
        <NumericAxisLeft scale={yScale} height={boundsHeight} />
      </g>
    </svg>
  );
});
Renderer.displayName = "HistogramRenderer";
