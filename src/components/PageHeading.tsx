import type { ReactNode } from "react";

interface PageHeadingProps {
  eyebrow: string;
  title: string;
  description: string;
  context?: string | null;
  contextLabel?: string;
  className?: string;
  trailing?: ReactNode;
}

export default function PageHeading({ eyebrow, title, description, context, contextLabel = "PROJECT", className = "", trailing }: PageHeadingProps) {
  return (
    <header className={`page-heading ${className}`.trim()}>
      <div className="page-heading-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
        {context && <div className="page-heading-context"><span>{contextLabel}</span><strong title={context}>{context}</strong></div>}
      </div>
      {trailing && <div className="page-heading-trailing">{trailing}</div>}
    </header>
  );
}
