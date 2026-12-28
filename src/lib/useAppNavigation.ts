import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ChatMessage, Page } from "./types";

interface UseAppNavigationOptions {
  setActivePage: Dispatch<SetStateAction<Page>>;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;
  setActiveConversationId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
}

export function useAppNavigation({
  setActivePage,
  setActiveProjectId,
  setActiveConversationId,
  setMessages,
  setSearchOpen,
}: UseAppNavigationOptions) {
  const navigate = useCallback((page: Page) => {
    setActivePage(page);
    setSearchOpen(false);
  }, [setActivePage, setSearchOpen]);

  const returnToPersonalWorkspace = useCallback(() => {
    setActiveProjectId(null);
    setActiveConversationId(null);
    setMessages([]);
    setActivePage("chat");
    setSearchOpen(false);
  }, [setActiveConversationId, setActivePage, setActiveProjectId, setMessages, setSearchOpen]);

  return { navigate, returnToPersonalWorkspace };
}
