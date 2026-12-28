interface DialogKeyboardEvent {
  key: string;
  shiftKey: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
}

const DIALOG_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function dismissDialogOnEscape(
  event: DialogKeyboardEvent,
  dismiss: () => void,
  stopPropagation = false,
): boolean {
  if (event.key !== "Escape") return false;
  event.preventDefault();
  if (stopPropagation) event.stopPropagation();
  dismiss();
  return true;
}

export function trapDialogTab(
  event: DialogKeyboardEvent,
  dialog: HTMLElement,
  activeElement: Element | null,
): boolean {
  if (event.key !== "Tab") return false;

  const focusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR),
  ).filter((element) => element.getAttribute("aria-hidden") !== "true");

  if (!focusable.length) {
    event.preventDefault();
    dialog.focus();
    return true;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (activeElement === first || activeElement === dialog)) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && (activeElement === last || !dialog.contains(activeElement))) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}
