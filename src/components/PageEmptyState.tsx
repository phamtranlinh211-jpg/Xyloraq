import type { ReactNode } from "react";

export interface PageEmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}

/** Shared empty-data presentation for workspace pages. */
export default function PageEmptyState({
  icon,
  title,
  description,
  children,
}: PageEmptyStateProps) {
  return (
    <div className="empty-page-card">
      <div className="empty-page-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
