import { useEffect, useState } from "react";
import type { MotionPreference, ThemePreference } from "./types";

const THEME_PREFERENCE_STORAGE_KEY = "xyloraq.theme-preference";
const MOTION_PREFERENCE_STORAGE_KEY = "xyloraq.motion-preference";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "xyloraq.sidebar-collapsed";
const SIDEBAR_WIDTH_STORAGE_KEY = "xyloraq.sidebar-width";
export const MIN_SIDEBAR_WIDTH = 224;
export const MAX_SIDEBAR_WIDTH = 360;
export const DEFAULT_SIDEBAR_WIDTH = 256;

function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.round(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width)));
}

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

function readSidebarWidth(): number {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (stored === null || stored.trim() === "") return DEFAULT_SIDEBAR_WIDTH;
    const parsed = Number(stored);
    return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_SIDEBAR_WIDTH;
  } catch {
    return DEFAULT_SIDEBAR_WIDTH;
  }
}

export function useAppPreferences() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [sidebarWidth, setSidebarWidthState] = useState<number>(readSidebarWidth);
  const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference);
  const [motionPreference, setMotionPreference] = useState<MotionPreference>(readMotionPreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const dark = themePreference === "dark" || (themePreference === "system" && systemPrefersDark);
  const setSidebarWidth = (next: number | ((current: number) => number)) => {
    setSidebarWidthState((current) => clampSidebarWidth(
      typeof next === "function" ? next(current) : next,
    ));
  };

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

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // Keep the in-memory sidebar width when browser storage is unavailable.
    }
  }, [sidebarWidth]);

  return {
    sidebarCollapsed,
    sidebarWidth,
    setSidebarWidth,
    setSidebarCollapsed,
    themePreference,
    setThemePreference,
    motionPreference,
    setMotionPreference,
    dark,
  };
}
