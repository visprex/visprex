import { useState } from "react";
import { Schema, NumberSchema, DataType, Value } from "@/schema";
import {
  applyTransform,
  computeTransformedDomain,
  TransformType,
  validateTransform,
} from "@/utils/transform";
import { Renderer } from "./Renderer";

const BUTTONS_HEIGHT = 50;

type HistogramProps = {
  width: number;
  height: number;
  matrix: Value[][];
  schema: Schema[],
  keys: string[]
};

export const Histogram = ({
  width,
  height,
  matrix,
  schema,
  keys
}: HistogramProps) => {
  const [selectedNumberData, setSelectedNumberData] = useState<number[]>(() =>
    schema[0].type === DataType.Number ? (matrix[0] as number[]) : []
  );
  const [selectedStringData, setSelectedStringData] = useState<{[key: string]:number}>(() =>
    schema[0].type === DataType.Number ? {} : schema[0].frequencies
  );

  const [currentIdx, setCurrentIdx] = useState(0);

  const [currentDomain, setCurrentDomain] = useState<[number, number]>(() =>
    schema[0].type === DataType.Number
      ? [(schema[0] as NumberSchema).range.min - 1, (schema[0] as NumberSchema).range.max + 1]
      : [0, Object.keys(schema[0].frequencies).length]
  );
  const [currentDataType, setCurrentDataType] = useState(() => schema[0].type);
  
  const [currentTransform, setCurrentTransform] = useState(TransformType.None);
  const [errorMessage, setErrorMessage] = useState("");

  function handleColumnSelect(idx: number) {
    setCurrentIdx(idx);
    const schemaItem = schema[idx];
    if (schemaItem.type === DataType.Number) {
      setCurrentDataType(DataType.Number);
      setSelectedNumberData(matrix[idx] as number[]);
      setCurrentDomain([schemaItem.range.min - 1, schemaItem.range.max + 1]);
    } else {
      setCurrentDataType(schemaItem.type);
      setSelectedStringData(schemaItem.frequencies);
      setCurrentDomain([0, Object.keys(schemaItem.frequencies).length]);
    }
    setCurrentTransform(TransformType.None);
    setErrorMessage("");
  }

  function handleTransform(key: TransformType) {
    const schemaItem = schema[currentIdx];
    if (schemaItem.type !== DataType.Number) {
      setCurrentTransform(key);
      setErrorMessage("");
      return;
    }

    const validationError = validateTransform(key, schemaItem.range.min);
    if (validationError) {
      setErrorMessage(validationError);
      setCurrentTransform(TransformType.None);
      return;
    }

    const currentData = matrix[currentIdx] as number[];
    setCurrentTransform(key);
    setSelectedNumberData(applyTransform(currentData, key));
    setCurrentDomain(computeTransformedDomain(schemaItem.range.min, schemaItem.range.max, key, true));
    setErrorMessage("");
  }

  return (
    <div id="histogram">
      <Renderer
        width={width}
        height={height - BUTTONS_HEIGHT}
        domain={currentDomain}
        data={currentDataType === DataType.Number ? selectedNumberData : selectedStringData}
        dataType={currentDataType}
      />
      <div className="flex overflow-x-auto">
          {
            keys.map((key, idx) => (
              <button
                key={key}
                className={`
                  border ${currentIdx === idx ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                  m-1 rounded-md px-2 py-1 text-sm
                  ${currentIdx === idx ? 'bg-indigo-500' : 'text-indigo-500'}
                  ${currentIdx === idx ? 'opacity-100' : 'opacity-70'}
                  h-8 whitespace-nowrap text-ellipsis`
                }
                onClick={() => handleColumnSelect(idx)}
              >
                {key}
              </button>
            ))
          }
      </div>
      <div>
          <span className='ml-5 font-serif font-thin italic'>f(x):</span>
          {
              [TransformType.None, TransformType.Squared, TransformType.Log10, TransformType.Log10Plus1, TransformType.Ln, TransformType.LnPlus1].map((key) => (
                <button
                  key={key}
                  className={`
                    border ${currentTransform === key ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                    m-1 rounded-md px-2 py-1 text-sm
                    ${currentTransform === key ? 'bg-indigo-500' : 'text-indigo-500'}
                    ${currentTransform === key ? 'opacity-100' : 'opacity-70'}
                    ${[DataType.Categorical, DataType.DateTime].includes(currentDataType) && key !== TransformType.None ?
                      'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50'  : 'cursor-pointer'
                    }
                    `
                  }
                  onClick={() => handleTransform(key)}
                >
                  {key}
                </button>
              )
            )
          }
          <span className="ml-2 text-red-400">{errorMessage}</span>
      </div>
    </div>
  );
};

export default Histogram;