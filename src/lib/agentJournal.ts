import type { AgentStepRecord, ToolExecutionRecord } from "./agentTypes";

export interface ToolExecutionGroup {
  id: string;
  title: string;
  executions: ToolExecutionRecord[];
}

/**
 * Keep each tool call attached to the plan step it was recorded against.
 * Missing/retired step references remain visible in a separate final group.
 */
export function groupToolExecutionsByStep(
  steps: AgentStepRecord[],
  executions: ToolExecutionRecord[],
): ToolExecutionGroup[] {
  const groups: ToolExecutionGroup[] = [];
  const knownStepIds = new Set(steps.map((step) => step.id));

  for (const step of steps) {
    const linkedExecutions = executions
      .filter((execution) => execution.stepId === step.id)
      .slice()
      .sort((left, right) => left.createdAt - right.createdAt);
    if (linkedExecutions.length > 0) {
      groups.push({
        id: step.id,
        title: step.title,
        executions: linkedExecutions,
      });
    }
  }

  const unlinkedExecutions = executions
    .filter((execution) => execution.stepId === null || !knownStepIds.has(execution.stepId))
    .slice()
    .sort((left, right) => left.createdAt - right.createdAt);

  if (unlinkedExecutions.length > 0) {
    groups.push({
      id: "unlinked",
      title: "Unlinked actions",
      executions: unlinkedExecutions,
    });
  }

  return groups;
}
