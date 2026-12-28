import { useEffect, useState } from "react";
import type { MotionPreference, ThemePreference } from "./types";

const THEME_PREFERENCE_STORAGE_KEY = "xyloraq.theme-preference";
const MOTION_PREFERENCE_STORAGE_KEY = "xyloraq.motion-preference";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "xyloraq.sidebar-collapsed";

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

export function useAppPreferences() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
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
    sidebarCollapsed,
    setSidebarCollapsed,
    themePreference,
    setThemePreference,
    motionPreference,
    setMotionPreference,
    dark,
  };
}
