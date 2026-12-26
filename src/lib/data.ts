import type { ProviderInfo } from "./types";

export const providers: ProviderInfo[] = [
  {
    id: "openai",
    name: "OpenAI",
    description: "GPT models and Responses API",
    mark: "O",
    status: "not-connected",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    description: "Gemini GenerateContent text API",
    mark: "G",
    status: "not-connected",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    description: "Claude models and Messages API",
    mark: "A",
    status: "not-connected",
  },
  {
    id: "groq",
    name: "Groq",
    description: "Fast hosted inference",
    mark: "G",
    status: "not-connected",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "Multi-provider model catalog and compatible chat API",
    mark: "R",
    status: "not-connected",
  },
  {
    id: "custom",
    name: "Custom endpoint",
    description: "OpenAI-compatible API endpoint",
    mark: "+",
    status: "not-connected",
  },
];

export const starterPrompts = [
  {
    icon: "code",
    title: "Build something",
    description: "Plan and create a project",
    prompt: "Help me plan and build a new software project.",
  },
  {
    icon: "terminal",
    title: "Work with code",
    description: "Review, debug or improve code",
    prompt: "Help me review a codebase and identify its most important issues.",
  },
  {
    icon: "layers",
    title: "Research a topic",
    description: "Organize information into a plan",
    prompt: "Help me research a topic and organize the findings into a clear plan.",
  },
  {
    icon: "workflow",
    title: "Automate a task",
    description: "Design a repeatable workflow",
    prompt: "Help me design a safe workflow to automate a repetitive task.",
  },
] as const;
