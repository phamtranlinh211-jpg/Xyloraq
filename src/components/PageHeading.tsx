import type { ReactNode } from "react";

export interface PageHeadingProps {
  eyebrow: string;
  title: string;
  description: string;
  className?: string;
  contentClassName?: string;
  eyebrowClassName?: string;
  children?: ReactNode;
}

/** Shared title/description structure for desktop workspace pages. */
export default function PageHeading({
  eyebrow,
  title,
  description,
  className = "secondary-page-heading",
  contentClassName = "page-heading-content",
  eyebrowClassName = "eyebrow",
  children,
}: PageHeadingProps) {
  return (
    <header className={className}>
      <div className={contentClassName}>
        <span className={eyebrowClassName}>{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
