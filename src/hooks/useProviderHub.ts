import { useCallback, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { AiModel, ProviderAccount, SaveProviderAccountInput } from "../lib/types";

interface UseProviderHubOptions {
  showToast: (message: string) => void;
  selectedModel: string;
  setSelectedModel: Dispatch<SetStateAction<string>>;
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

export function useProviderHub({
  showToast,
  selectedModel,
  setSelectedModel,
}: UseProviderHubOptions) {
  const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>([]);
  const [providerAccountsLoading, setProviderAccountsLoading] = useState(true);
  const [providerAccountsError, setProviderAccountsError] = useState<string | null>(null);
  const [models, setModels] = useState<AiModel[]>([]);
  const [modelsLoadingByAccount, setModelsLoadingByAccount] = useState<Record<string, boolean>>({});
  const [modelErrorsByAccount, setModelErrorsByAccount] = useState<Record<string, string>>({});
  const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map());

  const nextProviderCatalogGeneration = useCallback((accountId: string) => {
    const next = (providerCatalogGenerationRef.current.get(accountId) ?? 0) + 1;
    providerCatalogGenerationRef.current.set(accountId, next);
    return next;
  }, []);

  const refreshProviderModels = useCallback(async (account: ProviderAccount): Promise<number> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Provider model refresh requires the native Xyloraq desktop app.");
    const generation = nextProviderCatalogGeneration(account.id);
    setModelsLoadingByAccount((current) => ({ ...current, [account.id]: true }));
    setModelErrorsByAccount((current) => ({ ...current, [account.id]: "" }));
    try {
      const catalog = await invoke<AiModel[]>("fetch_provider_models", {
        provider: account.provider,
        accountId: account.id,
      });
      if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;
      setModels((current) => [
        ...current.filter((model) => model.accountId !== account.id),
        ...catalog,
      ]);
      setModelErrorsByAccount((current) => {
        const next = { ...current };
        delete next[account.id];
        return next;
      });
      return catalog.length;
    } catch (error) {
      const message = errorText(error);
      if (providerCatalogGenerationRef.current.get(account.id) === generation) {
        setModelErrorsByAccount((current) => ({ ...current, [account.id]: message }));
      }
      throw error;
    } finally {
      if (providerCatalogGenerationRef.current.get(account.id) === generation) {
        setModelsLoadingByAccount((current) => ({ ...current, [account.id]: false }));
      }
    }
  }, [nextProviderCatalogGeneration]);

  const refreshProviderAccounts = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) {
      setProviderAccountsLoading(false);
      return [] as ProviderAccount[];
    }
    setProviderAccountsLoading(true);
    setProviderAccountsError(null);
    let accounts: ProviderAccount[];
    try {
      accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    } catch (error) {
      setProviderAccountsError(errorText(error));
      throw error;
    } finally {
      setProviderAccountsLoading(false);
    }
    // Keep the last successful list visible if a later refresh fails.
    setProviderAccounts(accounts);

    // Invalidate older refreshes so a late response cannot repopulate a removed account.
    for (const accountId of providerCatalogGenerationRef.current.keys()) nextProviderCatalogGeneration(accountId);
    const configured = accounts.filter((account) => account.credentialConfigured);
    const configuredIds = new Set(configured.map((account) => account.id));
    const generations = new Map(configured.map((account) => [account.id, nextProviderCatalogGeneration(account.id)]));
    setModels((current) => current.filter((model) => configuredIds.has(model.accountId)));
    setModelsLoadingByAccount((current) => {
      const next = { ...current };
      for (const account of configured) next[account.id] = true;
      return next;
    });
    setModelErrorsByAccount((current) => {
      const next = { ...current };
      for (const account of configured) delete next[account.id];
      return next;
    });
    const results = await Promise.all(configured.map(async (account) => {
      try {
        const catalog = await invoke<AiModel[]>("fetch_provider_models", {
          provider: account.provider,
          accountId: account.id,
        });
        return { accountId: account.id, generation: generations.get(account.id), catalog, error: null as string | null };
      } catch (error) {
        return { accountId: account.id, generation: generations.get(account.id), catalog: [] as AiModel[], error: errorText(error) };
      }
    }));
    for (const result of results) {
      if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue;
      if (result.error) {
        setModelErrorsByAccount((current) => ({ ...current, [result.accountId]: result.error as string }));
      } else {
        setModels((current) => [
          ...current.filter((model) => model.accountId !== result.accountId),
          ...result.catalog,
        ]);
      }
      setModelsLoadingByAccount((current) => ({ ...current, [result.accountId]: false }));
    }
    return accounts;
  }, [nextProviderCatalogGeneration]);

  const retryProviderAccounts = useCallback(() => {
    void refreshProviderAccounts().catch((error) => {
      showToast("Provider accounts could not be loaded: " + errorText(error));
    });
  }, [refreshProviderAccounts, showToast]);

  const saveProviderAccount = useCallback(async (input: SaveProviderAccountInput): Promise<ProviderAccount> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Provider credentials can only be managed inside the native desktop app.");
    const saved = await invoke<ProviderAccount>("save_provider_account", { input });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
    try {
      await refreshProviderModels(saved);
    } catch (error) {
      showToast(saved.label + " was saved, but its model catalog could not be loaded: " + errorText(error));
    }
    return saved;
  }, [refreshProviderModels, showToast]);

  const removeProviderAccount = useCallback(async (account: ProviderAccount): Promise<void> => {
    const { invoke } = await import("@tauri-apps/api/core");
    nextProviderCatalogGeneration(account.id);
    await invoke<void>("remove_provider_account", { provider: account.provider, accountId: account.id });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
    setModels((current) => current.filter((model) => model.accountId !== account.id));
    setModelErrorsByAccount((current) => {
      const next = { ...current };
      delete next[account.id];
      return next;
    });
    setModelsLoadingByAccount((current) => {
      const next = { ...current };
      delete next[account.id];
      return next;
    });
    if (selectedModel.startsWith(account.provider + ":" + account.id + ":")) setSelectedModel("");
  }, [nextProviderCatalogGeneration, selectedModel, setSelectedModel]);

  const setDefaultProviderAccount = useCallback(async (account: ProviderAccount): Promise<void> => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke<void>("set_default_provider_account", { provider: account.provider, accountId: account.id });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
  }, []);

  return {
    providerAccounts,
    providerAccountsLoading,
    providerAccountsError,
    models,
    modelsLoadingByAccount,
    modelErrorsByAccount,
    refreshProviderModels,
    refreshProviderAccounts,
    retryProviderAccounts,
    saveProviderAccount,
    removeProviderAccount,
    setDefaultProviderAccount,
  };
}
