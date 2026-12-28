export function canReceiveFocus(element: HTMLElement | null): element is HTMLElement {
  if (!element?.isConnected || element.matches(":disabled")) return false;
  return element.closest('[hidden], [inert], [aria-hidden="true"]') === null;
}

export function restoreFocus(
  target: HTMLElement | null,
  fallback: HTMLElement | null = null,
): void {
  const destination = canReceiveFocus(target)
    ? target
    : canReceiveFocus(fallback)
      ? fallback
      : null;
  destination?.focus();
}
