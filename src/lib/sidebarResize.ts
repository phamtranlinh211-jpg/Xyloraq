export const MIN_SIDEBAR_WIDTH = 224;
export const MAX_SIDEBAR_WIDTH = 360;

export function getNextSidebarWidth(
  currentWidth: number,
  key: string,
  shiftKey: boolean,
): number | null {
  const step = shiftKey ? 24 : 8;
  let requestedWidth: number | null = null;
  if (key === "ArrowLeft" || key === "ArrowDown") requestedWidth = currentWidth - step;
  if (key === "ArrowRight" || key === "ArrowUp") requestedWidth = currentWidth + step;
  if (key === "Home") requestedWidth = MIN_SIDEBAR_WIDTH;
  if (key === "End") requestedWidth = MAX_SIDEBAR_WIDTH;
  if (requestedWidth === null) return null;
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, requestedWidth));
}
