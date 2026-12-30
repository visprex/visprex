import { useMemo, useState } from 'react';
import { Dataset, Value } from '@/schema';
import { CorrelationMatrixData, calculateCorrelationMatrix } from '@/core';
import { ChartTooltip, TooltipRow } from '../shared';
import { Renderer } from './Renderer';

const correlationCache = new WeakMap<Value[][], CorrelationMatrixData>();

interface CorrelationMatrixProps {
  width: number;
  height: number;
  dataset: Dataset;
}

export type InteractionData = {
  xLabel: string;
  yLabel: string;
  xPos: number;
  yPos: number;
  value: number;
};

export const CorrelationMatrix = ({ width, height, dataset }: CorrelationMatrixProps) => {
  const { matrix, schema } = dataset;
  const corr = useMemo(() => {
    const cached = correlationCache.get(matrix);
    if (cached) return cached;
    const computed = calculateCorrelationMatrix(matrix, schema);
    correlationCache.set(matrix, computed);
    return computed;
  }, [matrix, schema]);
  const [hoveredCell, setHoveredCell] = useState<InteractionData | null>(null);

  return (
    <div style={{ position: 'relative' }}>
      <Renderer width={width} height={height} data={corr} setHoveredCell={setHoveredCell} />
      {hoveredCell && (
        <ChartTooltip
          left={hoveredCell.xPos}
          top={hoveredCell.yPos}
          className="-translate-y-1/2 text-sm"
        >
          <TooltipRow label="x" value={hoveredCell.xLabel} />
          <TooltipRow label="y" value={hoveredCell.yLabel} />
          <TooltipRow label="coefficient" value={String(hoveredCell.value)} />
        </ChartTooltip>
      )}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left text-sm text-gray-500">
          <thead className="bg-gray-50 text-xs uppercase text-gray-700">
            <tr>
              {schema.map((schemaItem) => (
                <td scope="col" className="px-6 py-3 font-bold" key={schemaItem.index}>
                  {schemaItem.index}
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b bg-white">
              {schema.map((schemaItem) => (
                <td scope="col" className="px-6 py-3" key={schemaItem.index}>
                  {schemaItem.key}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};