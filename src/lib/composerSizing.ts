export interface ComposerTextareaLayout {
  height: number;
  overflowY: "hidden" | "auto";
}

export function getComposerTextareaLayout(
  scrollHeight: number,
  maxHeight = 220,
  minHeight = 43,
): ComposerTextareaLayout {
  const minimum = Number.isFinite(minHeight) && minHeight > 0 ? Math.ceil(minHeight) : 43;
  const maximum = Number.isFinite(maxHeight) ? Math.max(minimum, Math.floor(maxHeight)) : 220;
  if (!Number.isFinite(scrollHeight) || scrollHeight <= 0) {
    return { height: minimum, overflowY: "hidden" };
  }

  const desired = Math.max(minimum, Math.ceil(scrollHeight));
  return {
    height: Math.min(desired, maximum),
    overflowY: desired > maximum ? "auto" : "hidden",
  };
}
