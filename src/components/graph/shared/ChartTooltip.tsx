import React from "react";
import { classNames } from "@/utils";

export interface ChartTooltipProps {
  left: number;
  top: number;
  className?: string;
  children: React.ReactNode;
}

export const ChartTooltip: React.FC<ChartTooltipProps> = ({
  left,
  top,
  className,
  children,
}) => (
  <div
    className={classNames(
      "pointer-events-none absolute rounded-md bg-black px-4 py-2 text-xs text-white opacity-80",
      className ?? ""
    )}
    style={{ left, top }}
  >
    {children}
  </div>
);

export const TooltipRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <b>{label}</b>
    <span>: </span>
    <span>{value}</span>
  </div>
);
