import { useEffect, useRef, useState } from "react";
import type { MotionPreference, ThemePreference } from "../lib/types";

const THEME_PREFERENCE_STORAGE_KEY = "xyloraq.theme-preference";
const MOTION_PREFERENCE_STORAGE_KEY = "xyloraq.motion-preference";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "xyloraq.sidebar-collapsed";
const SIDEBAR_WIDTH_STORAGE_KEY = "xyloraq.sidebar-width";

function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    return stored === "system" || stored === "light" || stored === "dark" ? stored : "light";
  } catch {
    return "light";
  }
}

function readMotionPreference(): MotionPreference {
  try {
    const stored = window.localStorage.getItem(MOTION_PREFERENCE_STORAGE_KEY);
    return stored === "system" || stored === "reduced" || stored === "full" ? stored : "system";
  } catch {
    return "system";
  }
}

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function readSidebarWidth(): number | null {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (stored === null || stored.trim() === "") return null;
    const width = Number(stored);
    return Number.isSafeInteger(width) && width >= 224 && width <= 360 ? width : null;
  } catch {
    return null;
  }
}

function getSidebarWidthBounds(viewportWidth: number): { min: number; max: number } {
  if (viewportWidth <= 1050) return { min: 224, max: 256 };
  if (viewportWidth <= 1280) return { min: 224, max: 300 };
  return { min: 224, max: 360 };
}

function defaultSidebarWidth(viewportWidth: number): number {
  if (viewportWidth <= 1050) return 224;
  if (viewportWidth <= 1280) return 242;
  return 258;
}

function clampSidebarWidth(width: number, viewportWidth: number): number {
  const bounds = getSidebarWidthBounds(viewportWidth);
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(width)));
}

export function useAppPreferences() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [sidebarPreferredWidth, setSidebarPreferredWidth] = useState<number | null>(readSidebarWidth);
  const sidebarPreferredWidthRef = useRef<number | null>(sidebarPreferredWidth);
  const [viewportWidth, setViewportWidth] = useState<number>(() => window.innerWidth);
  const sidebarWidthBounds = getSidebarWidthBounds(viewportWidth);
  const compactSidebarWidth = viewportWidth <= 620 ? 58 : 70;
  const preferredSidebarWidth = viewportWidth <= 820
    ? compactSidebarWidth
    : sidebarPreferredWidth === null
      ? defaultSidebarWidth(viewportWidth)
      : clampSidebarWidth(sidebarPreferredWidth, viewportWidth);
  const sidebarWidth = viewportWidth <= 820
    ? compactSidebarWidth
    : sidebarCollapsed ? 70 : preferredSidebarWidth;
  const sidebarCanResize = viewportWidth > 820 && !sidebarCollapsed;

  const updateSidebarPreferredWidth = (width: number) => {
    const nextWidth = clampSidebarWidth(width, viewportWidth);
    sidebarPreferredWidthRef.current = nextWidth;
    setSidebarPreferredWidth(nextWidth);
  };

  const persistSidebarPreferredWidth = () => {
    const width = sidebarPreferredWidthRef.current;
    if (width === null) return;
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width));
    } catch {
      // Keep the in-memory sidebar width when browser storage is unavailable.
    }
  };

  const resetSidebarPreferredWidth = () => {
    const nextWidth = defaultSidebarWidth(viewportWidth);
    sidebarPreferredWidthRef.current = nextWidth;
    setSidebarPreferredWidth(nextWidth);
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(nextWidth));
    } catch {
      // Keep the in-memory sidebar width when browser storage is unavailable.
    }
  };

  const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference);
  const [motionPreference, setMotionPreference] = useState<MotionPreference>(readMotionPreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const dark = themePreference === "dark" || (themePreference === "system" && systemPrefersDark);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const updateSystemTheme = () => setSystemPrefersDark(mediaQuery.matches);
    updateSystemTheme();
    mediaQuery.addEventListener("change", updateSystemTheme);
    return () => mediaQuery.removeEventListener("change", updateSystemTheme);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (themePreference === "system") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = themePreference;
    }
  }, [themePreference]);

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", updateViewportWidth, { passive: true });
    return () => window.removeEventListener("resize", updateViewportWidth);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference);
    } catch {
      // Keep the in-memory theme preference when browser storage is unavailable.
    }
  }, [themePreference]);

  useEffect(() => {
    document.documentElement.dataset.motionPreference = motionPreference;
  }, [motionPreference]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference);
    } catch {
      // Keep the in-memory motion preference when browser storage is unavailable.
    }
  }, [motionPreference]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed));
    } catch {
      // Keep the in-memory sidebar state when browser storage is unavailable.
    }
  }, [sidebarCollapsed]);

  return {
    dark,
    themePreference,
    setThemePreference,
    motionPreference,
    setMotionPreference,
    sidebarCollapsed,
    setSidebarCollapsed,
    sidebarWidthBounds,
    sidebarWidth,
    sidebarCanResize,
    updateSidebarPreferredWidth,
    persistSidebarPreferredWidth,
    resetSidebarPreferredWidth,
  };
}
