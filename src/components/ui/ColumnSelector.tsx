import React from "react";
import { ToggleButton } from "./ToggleButton";

export interface ColumnSelectorProps {
  keys: string[];
  isActive: (idx: number) => boolean;
  isDisabled?: (idx: number) => boolean;
  isHidden?: (idx: number) => boolean;
  getTitle?: (idx: number) => string | undefined;
  onSelect: (idx: number) => void;
}

export const ColumnSelector: React.FC<ColumnSelectorProps> = ({
  keys,
  isActive,
  isDisabled,
  isHidden,
  getTitle,
  onSelect,
}) => (
  <div className="flex overflow-x-auto">
    {keys.map((key, idx) => (
      <ToggleButton
        key={key}
        active={isActive(idx)}
        disabled={isDisabled?.(idx)}
        hidden={isHidden?.(idx)}
        title={getTitle?.(idx)}
        onClick={() => onSelect(idx)}
      >
        {key}
      </ToggleButton>
    ))}
  </div>
);
