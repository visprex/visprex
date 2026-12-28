import { memo } from "react";

type RectangleProps = {
  width: number;
  height: number;
  x: number;
  y: number;
};

const RECT_STYLE = {
  transition: "x 250ms ease-out, y 250ms ease-out, width 250ms ease-out, height 250ms ease-out",
};

export const Rectangle = memo((props: RectangleProps) => {
  const { x, y, width, height } = props;

  if (y === undefined) {
    return null;
  }

  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      opacity={0.7}
      stroke="#3F51B5"
      fill="#3F51B5"
      fillOpacity={0.3}
      strokeWidth={1}
      rx={1}
      style={RECT_STYLE}
    />
  );
});
Rectangle.displayName = "HistogramRectangle";
