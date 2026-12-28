import type { ReactNode } from "react";

interface PageHeadingProps {
  eyebrow: string;
  title: string;
  description: string;
  className?: string;
  trailing?: ReactNode;
}

export default function PageHeading({ eyebrow, title, description, className = "", trailing }: PageHeadingProps) {
  return (
    <header className={`page-heading ${className}`.trim()}>
      <div className="page-heading-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {trailing && <div className="page-heading-trailing">{trailing}</div>}
    </header>
  );
}
