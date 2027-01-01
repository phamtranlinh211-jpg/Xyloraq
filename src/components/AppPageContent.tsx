import type { ComponentProps } from "react";
import type { Page } from "../lib/types";
import AgentTasksPage from "./AgentTasksPage";
import ChatWorkspace from "./ChatWorkspace";
import SecondaryPage from "./SecondaryPage";

export interface AppPageContentProps {
  activePage: Page;
  chat: ComponentProps<typeof ChatWorkspace>;
  tasks: ComponentProps<typeof AgentTasksPage>;
  secondary: Omit<ComponentProps<typeof SecondaryPage>, "page">;
}

export default function AppPageContent({
  activePage,
  chat,
  tasks,
  secondary,
}: AppPageContentProps) {
  return (
    <main className="main-panel">
      <div className="main-page-layer">
        <div key={activePage} className="app-page-motion">
          {activePage === "chat" ? (
            <ChatWorkspace {...chat} />
          ) : activePage === "tasks" ? (
            <AgentTasksPage {...tasks} />
          ) : (
            <SecondaryPage page={activePage} {...secondary} />
          )}
        </div>
      </div>
    </main>
  );
}
