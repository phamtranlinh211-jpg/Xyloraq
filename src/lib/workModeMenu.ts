import type { Page, WorkMode } from "./types";

export interface WorkModeMenuOption {
  name: WorkMode;
  description: string;
  available: boolean;
  actionPage?: Page;
}

export const workModeMenuOptions: readonly WorkModeMenuOption[] = [
  { name: "Ask", description: "Send a normal model conversation", available: true },
  {
    name: "Plan",
    description: "Planning is being moved into the Chat execution flow.",
    available: false,
  },
  {
    name: "Agent",
    description: "Agent execution is being moved into Chat with inline tool activity.",
    available: false,
  },
  {
    name: "Goal",
    description: "Goal orchestration is not available in this release",
    available: false,
  },
];

export function getNextMenuFocusIndex(
  itemCount: number,
  currentIndex: number,
  key: string,
): number | null {
  if (!Number.isInteger(itemCount) || itemCount <= 0) return null;
  const hasCurrentIndex = Number.isInteger(currentIndex)
    && currentIndex >= 0
    && currentIndex < itemCount;

  if (key === "Home") return 0;
  if (key === "End") return itemCount - 1;
  if (key === "ArrowDown") {
    return hasCurrentIndex ? (currentIndex + 1) % itemCount : 0;
  }
  if (key === "ArrowUp") {
    return hasCurrentIndex ? (currentIndex - 1 + itemCount) % itemCount : itemCount - 1;
  }
  return null;
}
