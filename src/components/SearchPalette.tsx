import type { RefObject } from "react";
import { Search, X } from "lucide-react";
import type { ConversationSummary, Page, ProjectRecord } from "../lib/types";

export interface SearchPaletteAction {
  id: string;
  label: string;
  detail: string;
  keywords: string;
}

interface SearchPaletteProps {
  open: boolean;
  query: string;
  announcement: string;
  hasQuery: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  actions: SearchPaletteAction[];
  pages: Array<[Page, string]>;
  projects: ProjectRecord[];
  conversations: ConversationSummary[];
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onRunAction: (actionId: string) => void;
  onNavigate: (page: Page) => void;
  onOpenProject: (projectId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}

export default function SearchPalette({
  open,
  query,
  announcement,
  hasQuery,
  dialogRef,
  inputRef,
  actions,
  pages,
  projects,
  conversations,
  onQueryChange,
  onClose,
  onRunAction,
  onNavigate,
  onOpenProject,
  onOpenConversation,
}: SearchPaletteProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        ref={dialogRef}
        className="search-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Search Xyloraq"
        tabIndex={-1}
      >
        <div className="search-modal-input-wrap">
          <Search size={18} />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search pages, projects, conversations, actions..."
            aria-label="Search pages, projects, conversations and actions"
          />
          <button type="button" className="search-close" onClick={onClose} aria-label="Close search">
            <X size={17} />
          </button>
        </div>
        <div className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
        <div className="search-modal-result-list">
          {actions.length > 0 && (
            <div className="search-results-group">
              <div className="search-modal-label">ACTIONS</div>
              <div className="search-results">
                {actions.map((action) => (
                  <button type="button" key={action.id} data-search-result="true" onClick={() => onRunAction(action.id)}>
                    <span className="search-result-copy"><strong>{action.label}</strong><small>{action.detail}</small></span>
                    <span className="search-result-kind">Action ↵</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {pages.length > 0 && (
            <div className="search-results-group">
              <div className="search-modal-label">PAGES</div>
              <div className="search-results">
                {pages.map(([page, label]) => (
                  <button type="button" key={page} data-search-result="true" onClick={() => onNavigate(page)}>
                    <span className="search-result-copy"><strong>{label}</strong></span>
                    <span className="search-result-kind">Page ↵</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {projects.length > 0 && (
            <div className="search-results-group">
              <div className="search-modal-label">PROJECTS</div>
              <div className="search-results">
                {projects.map((project) => (
                  <button type="button" key={project.id} data-search-result="true" onClick={() => onOpenProject(project.id)}>
                    <span className="search-result-copy"><strong>{project.name}</strong><small>{project.rootPath}</small></span>
                    <span className="search-result-kind">Project ↵</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {conversations.length > 0 && (
            <div className="search-results-group">
              <div className="search-modal-label">CONVERSATIONS</div>
              <div className="search-results">
                {conversations.map((conversation) => (
                  <button type="button" key={conversation.id} data-search-result="true" onClick={() => onOpenConversation(conversation.id)}>
                    <span className="search-result-copy">
                      <strong>{conversation.title}</strong>
                      <small>{conversation.preview?.trim() || `${conversation.messageCount} messages`}</small>
                    </span>
                    <span className="search-result-kind">Conversation ↵</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {hasQuery && !actions.length && !pages.length && !projects.length && !conversations.length && (
            <div className="search-no-results">No matching pages, projects, conversations or actions.</div>
          )}
        </div>
        <div className="search-modal-footer">
          <span>↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close</span>
          <span>Workspace palette · local only</span>
        </div>
      </section>
    </div>
  );
}
