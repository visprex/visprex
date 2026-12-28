import { memo, useMemo } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { InteractionData } from "./CorrelationMatrix";

type RendererProps = {
  width: number;
  height: number;
  data: { x: string; y: string; coef: number }[];
  setHoveredCell: (hoveredCell: InteractionData | null) => void;
};

const MARGIN = { top: 10, right: 50, bottom: 30, left: 30 };

const colorScale = scaleLinear<string>()
  .domain([-1, 0, 1])
  .range(["#B22222", "#fff", "#000080"]);

export const Renderer = memo(({
  width,
  height,
  data,
  setHoveredCell,
}: RendererProps) => {
  const boundsWidth = width - MARGIN.right - MARGIN.left;
  const boundsHeight = height - MARGIN.top - MARGIN.bottom;

  const allYGroups = useMemo(() => [...new Set(data.map((d) => d.y))], [data]);
  const allXGroups = useMemo(() => [...new Set(data.map((d) => d.x))], [data]);

  const domainIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < allXGroups.length; i++) {
      map.set(allXGroups[i], i);
    }
    return map;
  }, [allXGroups]);

  const xScale = useMemo(() => {
    return scaleBand()
      .range([0, boundsWidth])
      .domain(allXGroups)
      .padding(0.01);
  }, [allXGroups, boundsWidth]);

  const yScale = useMemo(() => {
    return scaleBand()
      .range([0, boundsHeight])
      .domain(allYGroups)
      .padding(0.01);
  }, [allYGroups, boundsHeight]);

  const allShapes = useMemo(() => {
    const xBandwidth = xScale.bandwidth();
    const yBandwidth = yScale.bandwidth();

    return data.map((d, i) => {
      const x = xScale(d.x);
      const y = yScale(d.y);

      if (d.coef === null || x === undefined || y === undefined) {
        return null;
      }

      const yPos = domainIndex.get(d.y) ?? -1;
      const xPos = domainIndex.get(d.x) ?? -1;
      if (xPos > yPos) {
        return null;
      }

      return (
        <rect
          key={i}
          x={x}
          y={y}
          width={xBandwidth}
          height={yBandwidth}
          opacity={0.7}
          fill={Number.isFinite(d.coef) ? colorScale(d.coef) : "gray"}
          rx={5}
          stroke={"white"}
          onMouseEnter={() => {
            setHoveredCell({
              xLabel: d.x,
              yLabel: d.y,
              xPos: x + xBandwidth + MARGIN.left,
              yPos: y + yBandwidth / 2 + MARGIN.top,
              value: Math.round(d.coef * 100) / 100,
            });
          }}
          onMouseLeave={() => setHoveredCell(null)}
          cursor="pointer"
        />
      );
    });
  }, [data, xScale, yScale, domainIndex, setHoveredCell]);

  const xLabels = useMemo(() => {
    const halfBandwidth = xScale.bandwidth() / 2;
    return allXGroups.map((name, i) => {
      const x = xScale(name);

      if (x === undefined) {
        return null;
      }
      return (
        <text
          key={i}
          x={x + halfBandwidth}
          y={boundsHeight + 10}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={10}
        >
          {i}
        </text>
      );
    });
  }, [allXGroups, xScale, boundsHeight]);

  const yLabels = useMemo(() => {
    const halfBandwidth = yScale.bandwidth() / 2;
    return allYGroups.map((name, i) => {
      const y = yScale(name);

      if (y === undefined) {
        return null;
      }
      return (
        <text
          key={i}
          x={-15}
          y={y + halfBandwidth}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={10}
        >
          {i}
        </text>
      );
    });
  }, [allYGroups, yScale]);

  return (
    <svg width={width} height={height}>
      <g
        width={boundsWidth}
        height={boundsHeight}
        transform={`translate(${[MARGIN.left, MARGIN.top].join(",")})`}
      >
        {allShapes}
        {xLabels}
        {yLabels}
      </g>
    </svg>
  );
});
Renderer.displayName = "CorrelationMatrixRenderer";
