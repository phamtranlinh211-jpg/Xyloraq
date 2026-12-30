import {
  Activity,
  BookOpen,
  Info,
  ListTodo,
  Clock3,
  Folder,
  FolderPlus,
  MessageSquare,
  Monitor,
  Plug,
  Power,
  Settings,
  TerminalSquare,
  SquarePen,
  X,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { ConversationSummary, Page, ProjectRecord } from "../lib/types";
import Tooltip from "./Tooltip";

const MIN_SIDEBAR_WIDTH = 224;
const MAX_SIDEBAR_WIDTH = 360;
const SIDEBAR_RESIZE_STEP = 8;
const SIDEBAR_RESIZE_LARGE_STEP = 24;

interface SidebarProps {
  activePage: Page;
  collapsed: boolean;
  expandedWidth: number;
  onExpandedWidthChange: (width: number) => void;
  onNavigate: (page: Page) => void;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onSelectProject: (projectId: string) => void;
  onClearProject: () => void;
  activeConversationId: string | null;
  activeProjectId: string | null;
  conversations: ConversationSummary[];
  projects: ProjectRecord[];
  profileMenuOpen: boolean;
  profileMenuAnchorRef: RefObject<HTMLDivElement | null>;
  profileTriggerRef: RefObject<HTMLButtonElement | null>;
  runtimeReady: boolean;
  configuredProviderAccountCount: number;
  availableModelCount: number;
  onToggleProfileMenu: () => void;
  onCloseProfileMenu: () => void;
  onOpenSettingsSection: (section: "diagnostics" | "about") => void;
  onQuit: () => void;
}

interface NavEntry {
  label: string;
  page: Page;
  icon: LucideIcon;
}

const mainNavigation: NavEntry[] = [
  { label: "Tasks", page: "tasks", icon: ListTodo },
  { label: "Computer Control", page: "computer", icon: Monitor },
  { label: "Terminal", page: "terminal", icon: TerminalSquare },
  { label: "Library", page: "library", icon: BookOpen },
  { label: "Plugins", page: "plugins", icon: Plug },
  { label: "Accounts", page: "accounts", icon: Users },
];

export default function Sidebar({
  activePage,
  collapsed,
  expandedWidth,
  onExpandedWidthChange,
  onNavigate,
  onNewChat,
  onSelectConversation,
  onSelectProject,
  onClearProject,
  activeConversationId,
  activeProjectId,
  conversations,
  projects,
  profileMenuOpen,
  profileMenuAnchorRef,
  profileTriggerRef,
  runtimeReady,
  configuredProviderAccountCount,
  availableModelCount,
  onToggleProfileMenu,
  onCloseProfileMenu,
  onOpenSettingsSection,
  onQuit,
}: SidebarProps) {
  const handleProfileMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseProfileMenu();
      profileTriggerRef.current?.focus();
      return;
    }
    if (event.key === "Tab") {
      onCloseProfileMenu();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;

    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])'));
    if (!items.length) return;
    event.preventDefault();
    const currentIndex = items.indexOf(event.currentTarget.ownerDocument.activeElement as HTMLButtonElement);
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : currentIndex < 0
          ? (event.key === "ArrowUp" ? items.length - 1 : 0)
          : event.key === "ArrowDown"
            ? (currentIndex + 1) % items.length
            : (currentIndex - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (collapsed) return;
    let nextWidth: number | null = null;
    const step = event.shiftKey ? SIDEBAR_RESIZE_LARGE_STEP : SIDEBAR_RESIZE_STEP;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") nextWidth = expandedWidth - step;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") nextWidth = expandedWidth + step;
    if (event.key === "Home") nextWidth = MIN_SIDEBAR_WIDTH;
    if (event.key === "End") nextWidth = MAX_SIDEBAR_WIDTH;
    if (nextWidth === null) return;
    event.preventDefault();
    onExpandedWidthChange(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, nextWidth)));
  };

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (collapsed || event.button !== 0) return;
    const sidebarElement = event.currentTarget.previousElementSibling;
    if (!(sidebarElement instanceof HTMLElement)) return;
    sidebarElement.classList.add("is-resizing");
    event.currentTarget.dataset.resizePointerId = String(event.pointerId);
    event.currentTarget.dataset.resizeStartX = String(event.clientX);
    event.currentTarget.dataset.resizeStartWidth = String(expandedWidth);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleResizePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    const pointerId = Number(target.dataset.resizePointerId);
    const startX = Number(target.dataset.resizeStartX);
    const startWidth = Number(target.dataset.resizeStartWidth);
    if (collapsed || pointerId !== event.pointerId || !Number.isFinite(startX) || !Number.isFinite(startWidth) || !target.hasPointerCapture(event.pointerId)) return;
    onExpandedWidthChange(Math.min(
      MAX_SIDEBAR_WIDTH,
      Math.max(MIN_SIDEBAR_WIDTH, startWidth + event.clientX - startX),
    ));
  };

  const handleResizePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const sidebarElement = event.currentTarget.previousElementSibling;
    if (sidebarElement instanceof HTMLElement) sidebarElement.classList.remove("is-resizing");
    if (Number(event.currentTarget.dataset.resizePointerId) === event.pointerId) {
      delete event.currentTarget.dataset.resizePointerId;
      delete event.currentTarget.dataset.resizeStartX;
      delete event.currentTarget.dataset.resizeStartWidth;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <>
    <aside id="main-sidebar" className={`sidebar ${collapsed ? "sidebar-collapsed" : ""}`} aria-label="Application sidebar">
      <div className="sidebar-scroll-area">
        <div className="sidebar-top-brand">
          <span className="brand-mark">X</span>
          <div className={`sidebar-brand-copy sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>
            <strong>Xyloraq</strong>
            <span>AI workspace</span>
          </div>
        </div>

        <Tooltip label="New chat" enabled={collapsed} block side="right">
          <button className="new-chat-button" type="button" onClick={onNewChat} aria-label="New chat">
          <SquarePen size={17} strokeWidth={1.8} />
          <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>New chat</span>
          <span className={`shortcut-hint sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Ctrl ⇧ N</span>
        </button>
        </Tooltip>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {mainNavigation.map(({ label, page, icon: Icon }) => (
            <Tooltip key={page} label={label} enabled={collapsed} block side="right">
              <button
              type="button"
              className={`sidebar-nav-item ${activePage === page ? "active" : ""}`}
              aria-current={activePage === page ? "page" : undefined}
              onClick={() => onNavigate(page)}
              aria-label={label}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{label}</span>
              </button>
            </Tooltip>
          ))}
        </nav>

        <div className="sidebar-divider" />

        <section className="sidebar-section" aria-label="Projects">
          <div className="sidebar-section-heading">
            <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Projects</span>
            <div className="sidebar-section-actions">
              {activeProjectId && (
                <Tooltip label="Return to personal workspace" side="right">
                  <button type="button" className="subtle-icon-button" onClick={onClearProject} aria-label="Return to personal workspace">
                  <X size={14} />
                </button>
                </Tooltip>
              )}
              <Tooltip label="Create project" side="right">
                <button
                  type="button"
                  className="subtle-icon-button"
                  onClick={() => onNavigate("projects")}
                  aria-label="Create project"
                >
                  <FolderPlus size={15} />
                </button>
              </Tooltip>
            </div>
          </div>
          {projects.length ? projects.slice(0, 12).map((project) => (
            <Tooltip key={project.id} label={`Open project ${project.name}`} enabled={collapsed} block side="right">
              <button
              className={`sidebar-project ${activeProjectId === project.id ? "active" : ""}`}
              type="button"
              aria-pressed={activeProjectId === project.id}
              onClick={() => onSelectProject(project.id)}
              aria-label={`Open project ${project.name}`}
            >
              <Folder size={16} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{project.name}</span>
            </button>
            </Tooltip>
          )) : (
            <div className="sidebar-empty-label">
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>No projects yet</span>
            </div>
          )}
        </section>

        <div className="sidebar-divider" />

        <section className="sidebar-section recent-section" aria-label="Recent conversations">
          <div className={`sidebar-section-heading recent-heading sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>
            <span>Recents</span>
            <Clock3 size={14} />
          </div>
          {conversations.length ? conversations.slice(0, 15).map((conversation) => (
            <Tooltip key={conversation.id} label={`Open conversation ${conversation.title}`} enabled={collapsed} block side="right">
              <button
              type="button"
              className={`sidebar-conversation ${activeConversationId === conversation.id ? "active" : ""}`}
              aria-pressed={activeConversationId === conversation.id}
              onClick={() => onSelectConversation(conversation.id)}
              aria-label={`Open conversation ${conversation.title}`}
            >
              <MessageSquare size={15} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{conversation.title}</span>
            </button>
            </Tooltip>
          )) : (
            <div className="empty-recents">
              <MessageSquare size={collapsed ? 16 : 18} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Your conversations will appear here.</span>
            </div>
          )}
        </section>
      </div>

      <div className="sidebar-footer">
        <div className="profile-menu-anchor" ref={profileMenuAnchorRef}>
          {profileMenuOpen && (
            <div
              className="profile-menu"
              role="menu"
              aria-label="Local workspace menu"
              onKeyDown={handleProfileMenuKeyDown}
            >
              <div className="profile-menu-heading">
                <span className="profile-avatar profile-menu-avatar">X</span>
                <span className="profile-menu-heading-copy">
                  <strong>Local workspace</strong>
                  <small>Personal Xyloraq workspace</small>
                </span>
              </div>
              <div className="profile-menu-runtime">
                <span className={`profile-runtime-dot ${runtimeReady ? "ready" : "preview"}`} />
                <strong>{runtimeReady ? "Desktop runtime ready" : "Local preview"}</strong>
                <small>{runtimeReady ? "Native workspace connected" : "Open the desktop app for local tools"}</small>
              </div>
              <div className="profile-menu-stats" aria-label="Workspace status">
                <div>
                  <strong>{configuredProviderAccountCount}</strong>
                  <span>Configured accounts</span>
                </div>
                <div>
                  <strong>{availableModelCount.toLocaleString()}</strong>
                  <span>Available models</span>
                </div>
              </div>
              <div className="profile-menu-divider" />
              <div className="profile-menu-section-label">Workspace</div>
              <nav className="profile-menu-navigation" aria-label="Workspace shortcuts">
                {[
                  { page: "accounts" as Page, label: "AI accounts", icon: Users },
                  { page: "projects" as Page, label: "Projects", icon: Folder },
                  { page: "library" as Page, label: "Library", icon: BookOpen },
                  { page: "tasks" as Page, label: "Tasks", icon: ListTodo },
                  { page: "settings" as Page, label: "Settings", icon: Settings },
                ].map(({ page, label, icon: Icon }) => (
                  <button
                    key={page}
                    type="button"
                    role="menuitem"
                    aria-label={`Open ${label}`}
                    aria-current={activePage === page ? "page" : undefined}
                    onClick={() => {
                      onCloseProfileMenu();
                      onNavigate(page);
                    }}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </nav>
              <div className="profile-menu-section-label profile-menu-app-label">Application</div>
              <nav className="profile-menu-navigation profile-menu-app-navigation" aria-label="Application shortcuts">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label="Open Diagnostics and support"
                  onClick={() => {
                    onCloseProfileMenu();
                    onOpenSettingsSection("diagnostics");
                  }}
                >
                  <Activity size={15} aria-hidden="true" />
                  <span>Diagnostics</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label="Open About Xyloraq"
                  onClick={() => {
                    onCloseProfileMenu();
                    onOpenSettingsSection("about");
                  }}
                >
                  <Info size={15} aria-hidden="true" />
                  <span>About Xyloraq</span>
                </button>
              </nav>
              <button
                type="button"
                className="profile-menu-quit"
                role="menuitem"
                tabIndex={-1}
                aria-label="Quit Xyloraq"
                disabled={!runtimeReady}
                title={runtimeReady ? "Close the Xyloraq desktop window" : "Available in the native desktop app"}
                onClick={() => {
                  onCloseProfileMenu();
                  onQuit();
                }}
              >
                <Power size={15} aria-hidden="true" />
                <span>Quit Xyloraq</span>
              </button>
              <div className="profile-menu-footer">
                <span>Local history · Requests go to the selected AI provider when sent</span>
              </div>
            </div>
          )}
          <Tooltip label="Local profile and settings" enabled={collapsed} block side="right">
            <button
            ref={profileTriggerRef}
            className={`profile-button ${profileMenuOpen ? "profile-button-open" : ""}`}
            type="button"
            onClick={onToggleProfileMenu}
            aria-label="Local profile and settings"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
          >
            <span className="profile-avatar">X</span>
            <span className={`profile-copy sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>
              <strong>Local workspace</strong>
              <small>Local app and provider status</small>
            </span>
            <Settings size={15} className={`profile-settings-icon sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed} />
          </button>
          </Tooltip>
        </div>
      </div>
    </aside>
    <div
      className="sidebar-resize-handle"
      role="separator"
      aria-label="Resize sidebar"
      aria-controls="main-sidebar"
      aria-orientation="vertical"
      aria-valuemin={MIN_SIDEBAR_WIDTH}
      aria-valuemax={MAX_SIDEBAR_WIDTH}
      aria-valuenow={expandedWidth}
      aria-valuetext={`${expandedWidth} pixels`}
      tabIndex={collapsed ? -1 : 0}
      title="Resize sidebar (arrow keys; Shift for larger steps)"
      onKeyDown={handleResizeKeyDown}
      onPointerDown={handleResizePointerDown}
      onPointerMove={handleResizePointerMove}
      onPointerUp={handleResizePointerEnd}
      onPointerCancel={handleResizePointerEnd}
      onDoubleClick={() => onExpandedWidthChange(256)}
    />
    </>
  );
}
