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
import type { ConversationSummary, Page, ProjectRecord } from "../lib/types";

interface SidebarProps {
  activePage: Page;
  collapsed: boolean;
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
  return (
    <aside id="main-sidebar" className={`sidebar ${collapsed ? "sidebar-collapsed" : ""}`} aria-label="Application sidebar">
      <div className="sidebar-scroll-area">
        <div className="sidebar-top-brand">
          <span className="brand-mark">X</span>
          {!collapsed && (
            <div className="sidebar-brand-copy">
              <strong>Xyloraq</strong>
              <span>AI workspace</span>
            </div>
          )}
        </div>

        <button className="new-chat-button" type="button" onClick={onNewChat} aria-label="New chat" title="New chat">
          <SquarePen size={17} strokeWidth={1.8} />
          {!collapsed && <span>New chat</span>}
          {!collapsed && <span className="shortcut-hint">Ctrl ⇧ N</span>}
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
              {!collapsed && <span>{label}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-divider" />

        <section className="sidebar-section" aria-label="Projects">
          <div className="sidebar-section-heading">
            {!collapsed && <span>Projects</span>}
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
              {!collapsed && <span>{project.name}</span>}
            </button>
          )) : (
            <div className="sidebar-empty-label">
              {!collapsed && <span>No projects yet</span>}
            </div>
          )}
        </section>

        <div className="sidebar-divider" />

        <section className="sidebar-section recent-section" aria-label="Recent conversations">
          {!collapsed && (
            <div className="sidebar-section-heading recent-heading">
              <span>Recents</span>
              <Clock3 size={14} />
            </div>
          )}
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
              {!collapsed && <span>{conversation.title}</span>}
            </button>
          )) : (
            <div className="empty-recents">
              <MessageSquare size={collapsed ? 16 : 18} />
              {!collapsed && <span>Your conversations will appear here.</span>}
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
          {!collapsed && (
            <span className="profile-copy">
              <strong>Local workspace</strong>
              <small>Provider account settings</small>
            </span>
          )}
          {!collapsed && <Settings size={15} className="profile-settings-icon" />}
        </button>
      </div>
    </aside>
  );
}
