/**
 * Single source of truth for Xyloraq Agent run budgets across Chat, Tasks,
 * and background Automations.
 *
 * Rust enforces hard ceilings on every run (`MAX_AGENT_ACTIONS_PER_RUN = 10_000`,
 * max duration 7 days, max tokens 1B, max cost 1M USD). Safe defaults keep runs
 * bounded unless the user explicitly opts into Unlimited (0 for time/tokens/cost).
 */

export const AGENT_BUDGET_LIMITS = {
  minActions: 1,
  maxActions: 10_000,
  minDurationMinutes: 0,
  maxDurationMinutes: 10_080, // 7 days
  minTokens: 0,
  maxTokens: 1_000_000_000,
  minCostUsd: 0,
  maxCostUsd: 1_000_000,
} as const;

export const DEFAULT_AGENT_BUDGET = {
  maxActions: 50,
  timeMinutes: 30,
  maxTokens: 200_000,
  costUsd: 0,
} as const;

export interface ParsedAgentBudget {
  maxActions: number;
  maxDurationMs: number;
  maxTokens: number;
  maxCostMicrousd: number;
}

export function validateAndBuildAgentBudget(input: {
  actionBudget: string | number;
  timeBudgetMinutes: string | number;
  tokenBudget: string | number;
  costBudgetUsd: string | number;
  hasModelPricing?: boolean;
}): ParsedAgentBudget {
  const maxActions = Number(input.actionBudget);
  const timeMinutes = Number(input.timeBudgetMinutes);
  const maxTokens = Number(input.tokenBudget);
  const costUsd = Number(input.costBudgetUsd);

  if (
    !Number.isInteger(maxActions)
    || maxActions < AGENT_BUDGET_LIMITS.minActions
    || maxActions > AGENT_BUDGET_LIMITS.maxActions
  ) {
    throw new Error(
      `Maximum actions must be an integer from ${AGENT_BUDGET_LIMITS.minActions} to ${AGENT_BUDGET_LIMITS.maxActions.toLocaleString()}.`,
    );
  }
  if (
    !Number.isInteger(timeMinutes)
    || timeMinutes < AGENT_BUDGET_LIMITS.minDurationMinutes
    || timeMinutes > AGENT_BUDGET_LIMITS.maxDurationMinutes
  ) {
    throw new Error(
      `Time limit must be 0 (unlimited) or an integer up to ${AGENT_BUDGET_LIMITS.maxDurationMinutes.toLocaleString()} minutes.`,
    );
  }
  if (
    !Number.isInteger(maxTokens)
    || maxTokens < AGENT_BUDGET_LIMITS.minTokens
    || maxTokens > AGENT_BUDGET_LIMITS.maxTokens
  ) {
    throw new Error(
      `Token limit must be 0 (unlimited) or an integer up to ${AGENT_BUDGET_LIMITS.maxTokens.toLocaleString()}.`,
    );
  }
  if (
    !Number.isFinite(costUsd)
    || costUsd < AGENT_BUDGET_LIMITS.minCostUsd
    || costUsd > AGENT_BUDGET_LIMITS.maxCostUsd
  ) {
    throw new Error(
      `Cost limit must be 0 (unlimited) or at most ${AGENT_BUDGET_LIMITS.maxCostUsd.toLocaleString()} USD.`,
    );
  }
  if (costUsd > 0 && input.hasModelPricing === false) {
    throw new Error(
      "This model does not provide both input and output token prices, so a cost limit cannot be enforced.",
    );
  }

  return {
    maxActions,
    maxDurationMs: timeMinutes * 60_000,
    maxTokens,
    maxCostMicrousd: Math.ceil(costUsd * 1_000_000),
  };
}

export function formatAgentBudgetSummary(budget: {
  maxActions: number;
  maxDurationMs: number;
  maxTokens: number;
  maxCostMicrousd: number;
}): string {
  const duration = budget.maxDurationMs > 0
    ? `${Math.round(budget.maxDurationMs / 60_000)}m`
    : "Unlimited time";
  const tokens = budget.maxTokens > 0
    ? `${budget.maxTokens.toLocaleString()} tokens`
    : "Unlimited tokens";
  const cost = budget.maxCostMicrousd > 0
    ? `$${(budget.maxCostMicrousd / 1_000_000).toFixed(2)}`
    : "No cost cap";
  return `${budget.maxActions} actions · ${duration} · ${tokens} · ${cost}`;
}
