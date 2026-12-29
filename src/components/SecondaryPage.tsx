import { ShieldCheck } from "lucide-react";
import ProviderHubPanel from "./ProviderHubPanel";
import PluginsPanel from "./PluginsPanel";
import ProjectsPage, { type ProjectsPageProps } from "./ProjectsPage";
import LibraryPage, { type LibraryPageProps } from "./LibraryPage";
import SettingsPage, { type SettingsPageProps } from "./SettingsPage";
import PageHeading from "./PageHeading";
import type { AiModel, Page, ProviderAccount, SaveProviderAccountInput } from "../lib/types";

interface SecondaryPageProps {
  page: Exclude<Page, "chat" | "tasks" | "terminal" | "computer">;
  runtimeReady: boolean;
  activeProjectId: string | null;
  onToast: (message: string) => void;
  providerAccounts: ProviderAccount[];
  providerAccountsLoading: boolean;
  providerAccountsError: string | null;
  onRetryProviderAccounts: () => Promise<ProviderAccount[]>;
  models: AiModel[];
  providerModelsLoading: Record<string, boolean>;
  providerCatalogErrors: Record<string, string>;
  onSaveProviderAccount: (input: SaveProviderAccountInput) => Promise<ProviderAccount>;
  onRefreshProviderAccount: (account: ProviderAccount) => Promise<number>;
  onRemoveProviderAccount: (account: ProviderAccount) => Promise<void>;
  onSetDefaultProviderAccount: (account: ProviderAccount) => Promise<void>;
  projectsPage: Omit<ProjectsPageProps, "active">;
  libraryPage: Omit<LibraryPageProps, "active">;
  settingsPage: Omit<SettingsPageProps, "active">;
}

const pageMeta: Record<Exclude<Page, "chat" | "tasks" | "terminal" | "computer">, { eyebrow: string; title: string; description: string }> = {
  projects: {
    eyebrow: "WORKSPACES",
    title: "Projects",
    description: "Keep conversations, files, instructions and agent work organized by project.",
  },
  library: {
    eyebrow: "KNOWLEDGE",
    title: "Library",
    description: "A local home for your documents, notes, saved outputs and project knowledge.",
  },
  plugins: {
    eyebrow: "EXTENSIONS",
    title: "Plugins",
    description: "Extend Xyloraq with MCP servers, skills and trusted integrations.",
  },
  accounts: {
    eyebrow: "MODEL HUB",
    title: "Accounts",
    description: "Connect AI provider accounts, manage credentials and refresh the models available to each account.",
  },
  settings: {
    eyebrow: "PREFERENCES",
    title: "Settings",
    description: "Configure the desktop workspace and its local behavior.",
  },
};

export default function SecondaryPage({
  page,
  runtimeReady,
  activeProjectId,
  onToast,
  providerAccounts,
  providerAccountsLoading,
  providerAccountsError,
  onRetryProviderAccounts,
  models,
  providerModelsLoading,
  providerCatalogErrors,
  onSaveProviderAccount,
  onRefreshProviderAccount,
  onRemoveProviderAccount,
  onSetDefaultProviderAccount,
  projectsPage,
  libraryPage,
  settingsPage,
}: SecondaryPageProps) {
  const meta = pageMeta[page];

  return (
    <div className="secondary-page">
      <div className="secondary-page-scroll">
        <PageHeading eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />

        {page === "accounts" && (
          <>
            <div className="section-toolbar">
              <div className="toolbar-label">
                <span className={`status-dot ${providerAccounts.some((account) => account.credentialConfigured) ? "active" : "muted"}`} />
                {providerAccountsLoading ? "Loading saved accounts…" : providerAccountsError ? "Account list unavailable" : `${providerAccounts.filter((account) => account.credentialConfigured).length} connected account${providerAccounts.filter((account) => account.credentialConfigured).length === 1 ? "" : "s"} · ${models.length.toLocaleString()} models loaded`}
              </div>
              <span className="accounts-version-label">Provider Hub</span>
            </div>
            <ProviderHubPanel
              runtimeReady={runtimeReady}
              accounts={providerAccounts}
              accountsLoading={providerAccountsLoading}
              accountsError={providerAccountsError}
              onRetryAccounts={onRetryProviderAccounts}
              models={models}
              loadingByAccount={providerModelsLoading}
              errorsByAccount={providerCatalogErrors}
              onSave={onSaveProviderAccount}
              onRefresh={onRefreshProviderAccount}
              onRemove={onRemoveProviderAccount}
              onSetDefault={onSetDefaultProviderAccount}
            />
            <div className="info-banner">
              <ShieldCheck size={17} />
              <div><strong>Credentials stay local.</strong><span>Provider API keys are stored by the Rust backend in the operating-system credential store. Model catalogs are fetched from each provider and cached only in application memory.</span></div>
            </div>
          </>
        )}

        <ProjectsPage active={page === "projects"} {...projectsPage} />

        <LibraryPage active={page === "library"} {...libraryPage} />

        {page === "plugins" && (
          <PluginsPanel
            runtimeReady={runtimeReady}
            activeProjectId={activeProjectId}
            onToast={onToast}
          />
        )}

        <SettingsPage active={page === "settings"} {...settingsPage} />
      </div>
    </div>
  );
}
