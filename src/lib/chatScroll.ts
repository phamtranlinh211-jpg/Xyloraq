export function isAwayFromLatest(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = 160,
): boolean {
  if (![scrollHeight, scrollTop, clientHeight, threshold].every(Number.isFinite)) return false;
  if (threshold < 0) return false;
  const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
  return distanceFromBottom > threshold;
}
