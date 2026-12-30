import React from "react";
import { TRANSFORM_OPTIONS, TransformType, formatTransformLabel } from "@/utils/transform";
import { ToggleButton } from "./ToggleButton";

export interface TransformSelectorProps {
  axisLabel?: string;
  title?: string;
  value: TransformType;
  disabled?: boolean;
  errorMessage?: string;
  onChange: (transform: TransformType) => void;
}

export const TransformSelector: React.FC<TransformSelectorProps> = ({
  axisLabel = "x",
  title,
  value,
  disabled = false,
  errorMessage,
  onChange,
}) => (
  <div className="mb-2">
    {title && <span className="font-semibold text-gray-500 mb-2">{title}</span>}
    <span className="ml-5 font-serif font-thin italic">f({axisLabel}):</span>
    {TRANSFORM_OPTIONS.map((opt) => (
      <ToggleButton
        key={opt}
        active={value === opt}
        disabled={disabled && opt !== TransformType.None}
        className="h-auto"
        onClick={() => onChange(opt)}
      >
        {formatTransformLabel(opt, axisLabel)}
      </ToggleButton>
    ))}
    {errorMessage && <span className="ml-2 text-red-400">{errorMessage}</span>}
  </div>
);
