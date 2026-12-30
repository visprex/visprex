import React from "react";
import { classNames } from "@/utils";

export interface ToggleButtonProps {
  active: boolean;
  disabled?: boolean;
  hidden?: boolean;
  title?: string;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}

export const ToggleButton: React.FC<ToggleButtonProps> = ({
  active,
  disabled = false,
  hidden = false,
  title,
  className,
  onClick,
  children,
}) => (
  <button
    type="button"
    disabled={disabled}
    hidden={hidden}
    title={title}
    aria-pressed={active}
    className={classNames(
      "m-1 h-8 rounded-md border px-2 py-1 text-sm whitespace-nowrap text-ellipsis",
      disabled
        ? "cursor-not-allowed border-gray-400 bg-gray-200 text-gray-500 opacity-50"
        : active
        ? "cursor-pointer border-indigo-500 bg-indigo-500 text-white opacity-100"
        : "cursor-pointer border-indigo-500 text-indigo-500 opacity-70",
      className ?? ""
    )}
    onClick={onClick}
  >
    {children}
  </button>
);
