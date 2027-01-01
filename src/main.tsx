import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/index.css";

async function bootstrap() {
  if (import.meta.env.VITE_XYLORAQ_WDIO === "true") {
    const wdioPlugin = await import("@wdio/tauri-plugin");
    if (typeof wdioPlugin.waitForInit !== "function") {
      throw new Error("The WebdriverIO frontend plugin does not expose waitForInit().");
    }
    await wdioPlugin.waitForInit();
  }

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
