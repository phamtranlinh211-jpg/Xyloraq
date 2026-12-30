import type { CSSProperties } from "react";

export type SkeletonVariant = "text" | "line" | "circle" | "card";

export interface SkeletonBlockProps {
  variant?: SkeletonVariant;
  width?: string;
  height?: string;
  className?: string;
}

export default function SkeletonBlock({
  variant = "line",
  width,
  height,
  className = "",
}: SkeletonBlockProps) {
  const style: CSSProperties = {};
  if (width) style.width = width;
  if (height) style.height = height;

  return (
    <span
      className={["ui-skeleton", "ui-skeleton-" + variant, className].filter(Boolean).join(" ")}
      style={style}
      aria-hidden="true"
    />
  );
}
