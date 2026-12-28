import {
  Bell,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Square,
  X,
} from "lucide-react";

interface TitleBarProps {
  sidebarCollapsed: boolean;
  versionLabel: string;
  onToggleSidebar: () => void;
  onSearch: () => void;
  onNotify: () => void;
  onWindowAction: (action: "minimize" | "maximize" | "close") => void;
}

export default function TitleBar({
  sidebarCollapsed,
  versionLabel,
  onToggleSidebar,
  onSearch,
  onNotify,
  onWindowAction,
}: TitleBarProps) {
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-left" data-tauri-drag-region>
        <button
          className="titlebar-icon-button"
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!sidebarCollapsed}
          aria-controls="main-sidebar"
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <div className="titlebar-brand" data-tauri-drag-region>
          <span className="brand-mark brand-mark-small">X</span>
          <span>Xyloraq</span>
          <span className="version-pill">{versionLabel}</span>
        </div>
      </div>

      <div className="titlebar-actions">
        <button id="titlebar-search-button" className="titlebar-icon-button" type="button" onClick={onSearch} aria-label="Search" title="Search (Ctrl+K / ⌘K)">
          <Search size={16} />
        </button>
        <button className="titlebar-icon-button" type="button" onClick={onNotify} aria-label="Notifications" title="Notifications">
          <Bell size={16} />
        </button>
        <span className="titlebar-separator" />
        <button className="window-control" type="button" onClick={() => onWindowAction("minimize")} aria-label="Minimize">
          <Minus size={15} />
        </button>
        <button className="window-control" type="button" onClick={() => onWindowAction("maximize")} aria-label="Maximize or restore">
          <Square size={12} />
        </button>
        <button className="window-control window-close" type="button" onClick={() => onWindowAction("close")} aria-label="Close">
          <X size={16} />
        </button>
      </div>
    </header>
  );
}
