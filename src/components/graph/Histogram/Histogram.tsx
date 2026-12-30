import { useMemo, useState } from "react";
import { DataType, Dataset, NumberSchema } from "@/schema";
import {
  applyTransform,
  computeTransformedDomain,
  TransformType,
  validateTransform,
} from "@/utils/transform";
import { ColumnSelector, TransformSelector } from "@/components/ui";
import { Renderer } from "./Renderer";

const BUTTONS_HEIGHT = 50;

type HistogramProps = {
  width: number;
  height: number;
  dataset: Dataset;
};

export const Histogram = ({ width, height, dataset }: HistogramProps) => {
  const { matrix, schema, keys } = dataset;
  const [currentIdx, setCurrentIdx] = useState(0);
  const [currentTransform, setCurrentTransform] = useState(TransformType.None);
  const [errorMessage, setErrorMessage] = useState("");

  const currentSchema = schema[currentIdx];
  const currentDataType = currentSchema.type;

  const { data, domain } = useMemo(() => {
    if (currentSchema.type === DataType.Number) {
      const numSchema = currentSchema as NumberSchema;
      const raw = matrix[currentIdx] as number[];
      return {
        data: applyTransform(raw, currentTransform),
        domain: computeTransformedDomain(
          numSchema.range.min,
          numSchema.range.max,
          currentTransform,
          true
        ),
      };
    }
    return {
      data: currentSchema.frequencies,
      domain: [0, Object.keys(currentSchema.frequencies).length] as [number, number],
    };
  }, [currentSchema, matrix, currentIdx, currentTransform]);

  function handleColumnSelect(idx: number) {
    setCurrentIdx(idx);
    setCurrentTransform(TransformType.None);
    setErrorMessage("");
  }

  function handleTransform(transform: TransformType) {
    if (currentSchema.type !== DataType.Number) {
      setCurrentTransform(TransformType.None);
      setErrorMessage("");
      return;
    }
    const validationError = validateTransform(transform, currentSchema.range.min);
    if (validationError) {
      setErrorMessage(validationError);
      setCurrentTransform(TransformType.None);
      return;
    }
    setCurrentTransform(transform);
    setErrorMessage("");
  }

  return (
    <div id="histogram">
      <Renderer
        width={width}
        height={height - BUTTONS_HEIGHT}
        domain={domain}
        data={data}
        dataType={currentDataType}
      />
      <ColumnSelector
        keys={keys}
        isActive={(idx) => idx === currentIdx}
        onSelect={handleColumnSelect}
      />
      <TransformSelector
        axisLabel="x"
        value={currentTransform}
        disabled={currentDataType !== DataType.Number}
        errorMessage={errorMessage}
        onChange={handleTransform}
      />
    </div>
  );
};

export default Histogram;