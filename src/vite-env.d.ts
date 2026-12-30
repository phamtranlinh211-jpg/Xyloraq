/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_XYLORAQ_WDIO?: "true" | "false";
}

declare module "@wdio/tauri-plugin";
