import { memo, useMemo } from "react";
import { BandScale, LinearScale } from "@/utils/scales";
import { convertNumberNotation } from "@/utils/notation";

const GRID_TICK_LENGTH = 10;

type NumericAxisBottomProps = {
  scale: LinearScale;
  width: number;
  height?: number;
  pixelsPerTick?: number;
  startX?: number;
  grid?: boolean;
};

export const NumericAxisBottom = memo(
  ({
    scale,
    width,
    height = 0,
    pixelsPerTick = 80,
    startX = 0,
    grid = false,
  }: NumericAxisBottomProps) => {
    const ticks = useMemo(() => {
      const tickCount = Math.max(2, Math.floor(width / pixelsPerTick));
      return scale.ticks(tickCount).map((value) => ({
        value,
        label: convertNumberNotation(Number(value.toPrecision(6))),
        offset: scale(value),
      }));
    }, [scale, width, pixelsPerTick]);

    if (grid) {
      return (
        <>
          {ticks.map(({ value, label, offset }) => (
            <g key={value} transform={`translate(${offset}, 0)`}>
              <line
                y1={GRID_TICK_LENGTH}
                y2={-height - GRID_TICK_LENGTH}
                stroke="#D2D7D3"
                strokeWidth={0.5}
                shapeRendering="crispEdges"
              />
              <text
                style={{
                  fontSize: "10px",
                  textAnchor: "middle",
                  transform: "translateY(20px)",
                  fill: "black",
                }}
              >
                {label}
              </text>
            </g>
          ))}
        </>
      );
    }

    return (
      <g fontSize="10px" fill="currentColor">
        <line x1={startX} x2={width} y1={0} y2={0} stroke="currentColor" />
        {ticks.map(({ value, label, offset }) => (
          <g key={value} transform={`translate(${offset},0)`}>
            <line y2={6} stroke="currentColor" />
            <text y={9} dy=".71em" textAnchor="middle">
              {label}
            </text>
          </g>
        ))}
      </g>
    );
  }
);
NumericAxisBottom.displayName = "NumericAxisBottom";

type NumericAxisLeftProps = {
  scale: LinearScale;
  height: number;
  width?: number;
  pixelsPerTick?: number;
  grid?: boolean;
};

export const NumericAxisLeft = memo(
  ({ scale, height, width = 0, pixelsPerTick = 40, grid = false }: NumericAxisLeftProps) => {
    const ticks = useMemo(() => {
      const tickCount = Math.max(2, Math.floor(height / pixelsPerTick));
      return scale.ticks(tickCount).map((value) => ({
        value,
        label: convertNumberNotation(Number(value.toPrecision(6))),
        offset: scale(value),
      }));
    }, [scale, height, pixelsPerTick]);

    if (grid) {
      return (
        <>
          {ticks.map(({ value, label, offset }) => (
            <g key={value} transform={`translate(0, ${offset})`}>
              <line
                x1={-GRID_TICK_LENGTH}
                x2={width + GRID_TICK_LENGTH}
                stroke="#D2D7D3"
                strokeWidth={0.5}
                shapeRendering="crispEdges"
              />
              <text
                style={{
                  fontSize: "10px",
                  textAnchor: "middle",
                  transform: "translateX(-20px)",
                  fill: "black",
                }}
              >
                {label}
              </text>
            </g>
          ))}
        </>
      );
    }

    return (
      <g fontSize="10px" fill="currentColor">
        <line x1={0} x2={0} y1={0} y2={height} stroke="currentColor" />
        {ticks.map(({ value, label, offset }) => (
          <g key={value} transform={`translate(0,${offset})`}>
            <line x2={-6} stroke="currentColor" />
            <text x={-9} dy=".32em" textAnchor="end">
              {label}
            </text>
          </g>
        ))}
      </g>
    );
  }
);
NumericAxisLeft.displayName = "NumericAxisLeft";

type DiscreteAxisBottomProps = {
  scale: BandScale;
  labels: string[];
  width: number;
  rotate?: boolean;
};

export const DiscreteAxisBottom = memo(
  ({ scale, labels, width, rotate = false }: DiscreteAxisBottomProps) => {
    const ticks = useMemo(() => {
      const halfBw = scale.bandwidth() / 2;
      return labels.map((label) => ({
        label,
        offset: (scale(label) ?? 0) + halfBw,
      }));
    }, [scale, labels]);

    return (
      <g fontSize="10px" fill="currentColor">
        <line x1={0} x2={width} y1={0} y2={0} stroke="currentColor" />
        {ticks.map((tick) => (
          <g key={tick.label} transform={`translate(${tick.offset},0)`}>
            <line y2={6} stroke="currentColor" />
            <text
              y={9}
              dy={rotate ? ".15em" : ".71em"}
              dx={rotate ? "-.8em" : undefined}
              textAnchor={rotate ? "end" : "middle"}
              transform={rotate ? "rotate(-20)" : undefined}
              fontSize={rotate ? "9px" : "10px"}
            >
              {tick.label}
            </text>
          </g>
        ))}
      </g>
    );
  }
);
DiscreteAxisBottom.displayName = "DiscreteAxisBottom";

type TimeAxisBottomProps = {
  ticks: { time: number; label: string; offset: number }[];
  width: number;
};

export const TimeAxisBottom = memo(({ ticks, width }: TimeAxisBottomProps) => (
  <g fontSize="10px" fill="currentColor">
    <line x1={0} x2={width} y1={0} y2={0} stroke="currentColor" />
    {ticks.map((tick) => (
      <g key={tick.time} transform={`translate(${tick.offset},0)`}>
        <line y2={6} stroke="currentColor" />
        <text y={9} dy=".71em" textAnchor="middle">
          {tick.label}
        </text>
      </g>
    ))}
  </g>
));
TimeAxisBottom.displayName = "TimeAxisBottom";
