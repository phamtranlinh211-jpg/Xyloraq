import type { ComponentProps } from "react";
import type { Page } from "../lib/types";
import AgentTasksPage from "./AgentTasksPage";
import ChatWorkspace from "./ChatWorkspace";
import ComputerControlPanel from "./ComputerControlPanel";
import SecondaryPage from "./SecondaryPage";
import TerminalWorkspace from "./TerminalWorkspace";

export interface AppPageContentProps {
  activePage: Page;
  chat: ComponentProps<typeof ChatWorkspace>;
  computer: ComponentProps<typeof ComputerControlPanel>;
  tasks: ComponentProps<typeof AgentTasksPage>;
  secondary: Omit<ComponentProps<typeof SecondaryPage>, "page">;
  terminal: ComponentProps<typeof TerminalWorkspace>;
}

export default function AppPageContent({
  activePage,
  chat,
  computer,
  tasks,
  secondary,
  terminal,
}: AppPageContentProps) {
  return (
    <main className="main-panel">
      <div
        className="main-page-layer"
        style={{ display: activePage === "terminal" ? "none" : "flex" }}
      >
        {activePage !== "terminal" ? (
          <div key={activePage} className="app-page-motion">
            {activePage === "chat" ? (
              <ChatWorkspace {...chat} />
            ) : activePage === "computer" ? (
              <ComputerControlPanel {...computer} />
            ) : activePage === "tasks" ? (
              <AgentTasksPage {...tasks} />
            ) : (
              <SecondaryPage page={activePage} {...secondary} />
            )}
          </div>
        ) : null}
      </div>
      <div
        className={`terminal-page-layer${activePage === "terminal" ? " app-page-motion" : ""}`}
        style={{ display: activePage === "terminal" ? "flex" : "none" }}
      >
        {/* Keep TerminalWorkspace mounted so switching pages preserves PTYs and scrollback. */}
        <TerminalWorkspace {...terminal} />
      </div>
    </main>
  );
}
