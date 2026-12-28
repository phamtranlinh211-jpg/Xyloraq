import { useCallback, useEffect, useRef, useState } from "react";
import { dismissDialogOnEscape, trapDialogTab } from "./dialogKeyboard";
import { restoreFocus } from "./focusManagement";

export function useSearchPalette() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchDialogRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchReturnFocusRef = useRef<HTMLElement | null>(null);

  const openSearch = useCallback(() => {
    if (searchOpen) return;
    const activeElement = document.activeElement;
    searchReturnFocusRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
    setSearchOpen(true);
    setSearchQuery("");
  }, [searchOpen]);

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  useEffect(() => {
    if (!searchOpen) return;
    const dialog = searchDialogRef.current;
    if (!dialog) return;
    const activeDialog: HTMLElement = dialog;

    searchInputRef.current?.focus();

    function keepFocusInside(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229) return;
      if (dismissDialogOnEscape(event, () => setSearchOpen(false), true)) return;
      if (
        event.key === "ArrowDown"
        || event.key === "ArrowUp"
        || event.key === "Home"
        || event.key === "End"
      ) {
        const results = Array.from(activeDialog.querySelectorAll<HTMLButtonElement>(
          'button[data-search-result="true"]:not([disabled])',
        ));
        if (!results.length) return;

        const activeElement = document.activeElement;
        const activeResultIndex = results.findIndex((button) => button === activeElement);
        const isSearchInput = activeElement === searchInputRef.current;

        if (event.key === "Home" || event.key === "End") {
          if (activeResultIndex < 0) return;
          event.preventDefault();
          results[event.key === "Home" ? 0 : results.length - 1].focus();
          return;
        }

        if (!isSearchInput && activeResultIndex < 0) return;
        event.preventDefault();
        const nextIndex = isSearchInput
          ? (event.key === "ArrowDown" ? 0 : results.length - 1)
          : (activeResultIndex + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        results[nextIndex].focus();
        return;
      }

      if (event.key === "Enter" && document.activeElement === searchInputRef.current) {
        const firstResult = activeDialog.querySelector<HTMLButtonElement>(
          'button[data-search-result="true"]:not([disabled])',
        );
        if (!firstResult) return;
        event.preventDefault();
        firstResult.click();
        return;
      }

      trapDialogTab(event, activeDialog, document.activeElement);
    }

    activeDialog.addEventListener("keydown", keepFocusInside);
    return () => {
      activeDialog.removeEventListener("keydown", keepFocusInside);
      const returnTarget = searchReturnFocusRef.current;
      searchReturnFocusRef.current = null;
      restoreFocus(returnTarget, document.getElementById("titlebar-search-button"));
    };
  }, [searchOpen]);

  return {
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    searchDialogRef,
    searchInputRef,
    openSearch,
    closeSearch,
  };
}
