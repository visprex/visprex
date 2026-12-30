import React from "react";

export interface EmptyStateProps {
  children: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ children }) => (
  <div className="mt-4 text-gray-600">{children}</div>
);
