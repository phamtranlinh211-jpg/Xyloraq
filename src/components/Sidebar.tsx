import {
  BookOpen,
  ListTodo,
  Clock3,
  Folder,
  FolderPlus,
  MessageSquare,
  Monitor,
  Plug,
  Settings,
  TerminalSquare,
  SquarePen,
  X,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { ConversationSummary, Page, ProjectRecord } from "../lib/types";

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
}: SidebarProps) {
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

        <button className="new-chat-button" type="button" onClick={onNewChat} aria-label="New chat" title="New chat">
          <SquarePen size={17} strokeWidth={1.8} />
          <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>New chat</span>
          <span className={`shortcut-hint sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Ctrl ⇧ N</span>
        </button>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {mainNavigation.map(({ label, page, icon: Icon }) => (
            <button
              key={page}
              type="button"
              className={`sidebar-nav-item ${activePage === page ? "active" : ""}`}
              aria-current={activePage === page ? "page" : undefined}
              onClick={() => onNavigate(page)}
              aria-label={label}
              title={label}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-divider" />

        <section className="sidebar-section" aria-label="Projects">
          <div className="sidebar-section-heading">
            <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Projects</span>
            <div className="sidebar-section-actions">
              {activeProjectId && (
                <button type="button" className="subtle-icon-button" onClick={onClearProject} aria-label="Return to personal workspace" title="Return to personal workspace">
                  <X size={14} />
                </button>
              )}
              <button
                type="button"
                className="subtle-icon-button"
                onClick={() => onNavigate("projects")}
                aria-label="Create project"
                title="Create project"
              >
                <FolderPlus size={15} />
              </button>
            </div>
          </div>
          {projects.length ? projects.slice(0, 12).map((project) => (
            <button
              className={`sidebar-project ${activeProjectId === project.id ? "active" : ""}`}
              key={project.id}
              type="button"
              aria-pressed={activeProjectId === project.id}
              onClick={() => onSelectProject(project.id)}
              aria-label={`Open project ${project.name}`}
              title={`${project.name}\n${project.rootPath}`}
            >
              <Folder size={16} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{project.name}</span>
            </button>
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
            <button
              key={conversation.id}
              type="button"
              className={`sidebar-conversation ${activeConversationId === conversation.id ? "active" : ""}`}
              aria-pressed={activeConversationId === conversation.id}
              onClick={() => onSelectConversation(conversation.id)}
              aria-label={`Open conversation ${conversation.title}`}
              title={conversation.title}
            >
              <MessageSquare size={15} strokeWidth={1.8} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>{conversation.title}</span>
            </button>
          )) : (
            <div className="empty-recents">
              <MessageSquare size={collapsed ? 16 : 18} />
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>Your conversations will appear here.</span>
            </div>
          )}
        </section>
      </div>

      <div className="sidebar-footer">
        <button
          className="profile-button"
          type="button"
          onClick={() => onNavigate("settings")}
          aria-label="Local profile and settings"
          title="Local profile and settings"
        >
          <span className="profile-avatar">X</span>
          <span className={`profile-copy sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed}>
            <strong>Local workspace</strong>
            <small>Provider account settings</small>
          </span>
          <Settings size={15} className={`profile-settings-icon sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`} aria-hidden={collapsed} />
        </button>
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
