import { cloneElement, useId, type ReactElement } from "react";

export interface TooltipTriggerProps {
  "aria-describedby"?: string;
  className?: string;
}

export interface TooltipProps {
  label: string;
  children: ReactElement<TooltipTriggerProps>;
}

/** Adds an accessible description and a visual hover/focus tooltip to one control. */
export default function Tooltip({ label, children }: TooltipProps) {
  const tooltipId = useId();
  const describedBy = [children.props["aria-describedby"], tooltipId]
    .filter(Boolean)
    .join(" ");

  const trigger = cloneElement(children, {
    "aria-describedby": describedBy,
    className: [children.props.className, "ui-tooltip-trigger"].filter(Boolean).join(" "),
  });

  return (
    <span className="ui-tooltip-anchor">
      {trigger}
      <span id={tooltipId} className="ui-tooltip-content" role="tooltip">{label}</span>
    </span>
  );
}
