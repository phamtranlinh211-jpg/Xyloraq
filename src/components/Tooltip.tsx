import { cloneElement, useId, type ReactElement } from "react";

export interface TooltipTriggerProps {
  "aria-describedby"?: string;
  className?: string;
}

export interface TooltipProps {
  label: string;
  enabled?: boolean;
  block?: boolean;
  side?: "top" | "right";
  children: ReactElement<TooltipTriggerProps>;
}

/** Adds an optional accessible description and visual hover/focus tooltip to one control. */
export default function Tooltip({ label, enabled = true, block = false, side = "top", children }: TooltipProps) {
  const tooltipId = useId();

  if (!enabled) return children;

  const describedBy = [children.props["aria-describedby"], tooltipId]
    .filter(Boolean)
    .join(" ");

  const trigger = cloneElement(children, {
    "aria-describedby": describedBy,
    className: [children.props.className, "ui-tooltip-trigger"].filter(Boolean).join(" "),
  });

  return (
    <span className={"ui-tooltip-anchor" + (block ? " ui-tooltip-anchor-block" : "")}>
      {trigger}
      <span id={tooltipId} className={"ui-tooltip-content" + (side === "right" ? " ui-tooltip-right" : "")} role="tooltip">{label}</span>
    </span>
  );
}
