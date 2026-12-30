import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const wdioEnabled = process.env.VITE_XYLORAQ_WDIO === "true";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: wdioEnabled
      ? []
      : {
          "@wdio/tauri-plugin": fileURLToPath(
            new URL("./src/testing/wdio-plugin-stub.ts", import.meta.url),
          ),
        },
  },
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: "chrome105",
    minify: true,
    sourcemap: false,
  },
});
