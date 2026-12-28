import { memo, useMemo } from "react";
import { ScaleLinear } from "d3-scale";
import { convertNumberNotation } from "@/utils/notation";

type AxisLeftProps = {
  yScale: ScaleLinear<number, number>;
  pixelsPerTick: number;
  width: number;
};

const TICK_LENGTH = 10;

export const AxisLeft = memo(({ yScale, pixelsPerTick, width }: AxisLeftProps) => {
  const ticks = useMemo(() => {
    const range = yScale.range();
    const height = range[0] - range[1];
    const numberOfTicksTarget = Math.floor(height / pixelsPerTick);

    return yScale.ticks(numberOfTicksTarget).map((value) => ({
      value,
      yOffset: yScale(value),
    }));
  }, [pixelsPerTick, yScale]);

  return (
    <>
      {ticks.map(({ value, yOffset }) => (
        <g key={value} transform={`translate(0, ${yOffset})`}>
          <line
            x1={-TICK_LENGTH}
            x2={width + TICK_LENGTH}
            stroke="#D2D7D3"
            strokeWidth={0.5}
            shapeRendering={"crispEdges"}
          />
          <text
            key={value}
            style={{
              fontSize: "10px",
              textAnchor: "middle",
              transform: "translateX(-20px)",
              fill: "black",
            }}
          >
            {convertNumberNotation(value)}
          </text>
        </g>
      ))}
    </>
  );
});
AxisLeft.displayName = "AxisLeft";
