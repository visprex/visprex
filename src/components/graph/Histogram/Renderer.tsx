import { memo, useEffect, useMemo, useRef } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { bin, type Bin } from "d3-array";
import { select } from "d3-selection";
import { axisBottom, axisLeft } from "d3-axis";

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
  const histRef = useRef(null);
  const boundsWidth = width - MARGIN.right - MARGIN.left;
  const boundsHeight = height - MARGIN.top - MARGIN.bottom;
  const isDiscrete = dataType === DataType.Categorical || dataType === DataType.DateTime;

  const discreteKeys = useMemo(
    () => (isDiscrete ? Object.keys(data) : []),
    [isDiscrete, data]
  );
  const tooManyUniqueValues = isDiscrete && discreteKeys.length > MAX_UNIQUE_CATEGORICAL_BINS;

  const xLabelScale = useMemo(() => {
    if (!isDiscrete || tooManyUniqueValues) {
      return scaleBand();
    }
    return scaleBand()
      .range([0, boundsWidth])
      .domain(discreteKeys)
      .padding(0.2);
  }, [isDiscrete, tooManyUniqueValues, discreteKeys, boundsWidth]);

  const xScale = useMemo(() => {
    return scaleLinear().domain(domain).range([10, boundsWidth]);
  }, [domain, boundsWidth]);

  const buckets = useMemo(() => {
    if (tooManyUniqueValues) {
      return [];
    }
    if (isDiscrete) {
      const record = data as Record<string, number>;
      return discreteKeys.map((key, index) => ({
        x0: index,
        x1: index + 1,
        length: record[key],
      } as Bin<number, number>));
    }
    return bin()
      .value((d) => d)
      .domain(domain)
      .thresholds(xScale.ticks(BUCKET_NUMBER))(data as number[]);
  }, [tooManyUniqueValues, isDiscrete, data, discreteKeys, xScale, domain]);

  const yScale = useMemo(() => {
    let max = 0;
    for (let i = 0; i < buckets.length; i++) {
      const len = buckets[i]?.length ?? 0;
      if (len > max) max = len;
    }
    return scaleLinear().range([boundsHeight, 0]).domain([0, max]).nice();
  }, [buckets, boundsHeight]);

  useEffect(() => {
    if (tooManyUniqueValues || !histRef.current) return;
    const svg = select(histRef.current);
    svg.selectAll("*").remove();

    const xAxisGenerator = isDiscrete ? axisBottom(xLabelScale) : axisBottom(xScale);
    svg
      .append("g")
      .attr("transform", "translate(0," + boundsHeight + ")")
      .call(xAxisGenerator);
    if (isDiscrete && discreteKeys.length > 10) {
      svg
        .selectAll("text")
        .style("text-anchor", "end")
        .attr("dx", "-.8em")
        .attr("dy", ".15em")
        .attr("transform", "rotate(-20)")
        .attr("font-size", "9px");
    }
    const yAxisGenerator = axisLeft(yScale);
    svg
      .append("g")
      .call(yAxisGenerator);
  }, [tooManyUniqueValues, isDiscrete, discreteKeys.length, xScale, yScale, xLabelScale, boundsHeight]);

  const rectangles = useMemo(() => {
    if (tooManyUniqueValues) {
      return null;
    }
    return buckets.map((bucket, i) => {
      const { x0, x1 } = bucket;
      if (x0 === undefined || x1 === undefined) {
        return null;
      }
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
        <g
          width={boundsWidth}
          height={boundsHeight}
          transform={`translate(${[MARGIN.left, MARGIN.top].join(",")})`}
        >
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
        <g
          width={boundsWidth}
          height={boundsHeight}
          transform={`translate(${[MARGIN.left, MARGIN.top].join(",")})`}
        >
          {rectangles}
        </g>
        <g
          width={boundsWidth}
          height={boundsHeight}
          ref={histRef}
          transform={`translate(${[MARGIN.left, MARGIN.top].join(",")})`}
        />
      </svg>
  );
});
Renderer.displayName = "HistogramRenderer";
