import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { CorrelationMatrixData } from '@/core';
import { interpolateCorrelationColor } from '@/utils/scales';
import { InteractionData } from './CorrelationMatrix';

type RendererProps = {
  width: number;
  height: number;
  data: CorrelationMatrixData;
  setHoveredCell: (hoveredCell: InteractionData | null) => void;
};

const MARGIN = { top: 10, right: 50, bottom: 30, left: 30 };
const PADDING = 0.01;

export const Renderer = memo(({ width, height, data, setHoveredCell }: RendererProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const svgRectRef = useRef<DOMRect | null>(null);
  const lastCellRef = useRef<number>(-1);

  const boundsWidth = Math.max(0, width - MARGIN.right - MARGIN.left);
  const boundsHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);
  const { keys, values, size } = data;

  useEffect(() => {
    svgRectRef.current = null;
  }, [width, height]);

  const geometry = useMemo(() => {
    if (size === 0) {
      return { xStep: 0, yStep: 0, xBw: 0, yBw: 0, xStart: 0, yStart: 0 };
    }
    const denom = Math.max(1, size - PADDING + PADDING * 2);
    const xStep = boundsWidth / denom;
    const yStep = boundsHeight / denom;
    return {
      xStep,
      yStep,
      xBw: Math.max(0, xStep * (1 - PADDING)),
      yBw: Math.max(0, yStep * (1 - PADDING)),
      xStart: xStep * PADDING,
      yStart: yStep * PADDING,
    };
  }, [size, boundsWidth, boundsHeight]);

  const allShapes = useMemo(() => {
    if (size === 0) return null;
    const { xStep, yStep, xBw, yBw, xStart, yStart } = geometry;
    const rects: React.ReactElement[] = [];

    for (let yIdx = 0; yIdx < size; yIdx++) {
      const y = yStart + yIdx * yStep;
      for (let xIdx = 0; xIdx <= yIdx; xIdx++) {
        const coef = values[xIdx * size + yIdx];
        rects.push(
          <rect
            key={xIdx * size + yIdx}
            x={xStart + xIdx * xStep}
            y={y}
            width={xBw}
            height={yBw}
            opacity={0.7}
            fill={Number.isFinite(coef) ? interpolateCorrelationColor(coef) : 'gray'}
            rx={5}
            stroke="white"
          />
        );
      }
    }
    return rects;
  }, [size, values, geometry]);

  const xLabels = useMemo(() => {
    const { xStep, xBw, xStart } = geometry;
    const halfBw = xBw / 2;
    return keys.map((_, i) => (
      <text
        key={i}
        x={xStart + i * xStep + halfBw}
        y={boundsHeight + 10}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={10}
      >
        {i}
      </text>
    ));
  }, [keys, geometry, boundsHeight]);

  const yLabels = useMemo(() => {
    const { yStep, yBw, yStart } = geometry;
    const halfBw = yBw / 2;
    return keys.map((_, i) => (
      <text
        key={i}
        x={-15}
        y={yStart + i * yStep + halfBw}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={10}
      >
        {i}
      </text>
    ));
  }, [keys, geometry]);

  const handleMouseEnter = useCallback(() => {
    if (svgRef.current) {
      svgRectRef.current = svgRef.current.getBoundingClientRect();
    }
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (size === 0 || !svgRef.current) return;
      const rect = svgRectRef.current ?? svgRef.current.getBoundingClientRect();
      svgRectRef.current = rect;
      const mx = e.clientX - rect.left - MARGIN.left;
      const my = e.clientY - rect.top - MARGIN.top;

      const { xStep, yStep, xBw, yBw, xStart, yStart } = geometry;
      if (xStep <= 0 || yStep <= 0) return;

      const xIdx = Math.floor((mx - xStart) / xStep);
      const yIdx = Math.floor((my - yStart) / yStep);

      if (xIdx < 0 || xIdx >= size || yIdx < 0 || yIdx >= size || xIdx > yIdx) {
        if (lastCellRef.current !== -1) {
          lastCellRef.current = -1;
          setHoveredCell(null);
        }
        return;
      }

      const cellId = xIdx * size + yIdx;
      if (cellId === lastCellRef.current) return;
      lastCellRef.current = cellId;

      const coef = values[cellId];
      setHoveredCell({
        xLabel: keys[xIdx],
        yLabel: keys[yIdx],
        xPos: xStart + xIdx * xStep + xBw + MARGIN.left,
        yPos: yStart + yIdx * yStep + yBw / 2 + MARGIN.top,
        value: Math.round(coef * 100) / 100,
      });
    },
    [size, geometry, values, keys, setHoveredCell]
  );

  const handleMouseLeave = useCallback(() => {
    svgRectRef.current = null;
    if (lastCellRef.current !== -1) {
      lastCellRef.current = -1;
      setHoveredCell(null);
    }
  }, [setHoveredCell]);

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ cursor: 'pointer' }}
    >
      <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
        {allShapes}
        {xLabels}
        {yLabels}
      </g>
    </svg>
  );
});
Renderer.displayName = 'CorrelationMatrixRenderer';
