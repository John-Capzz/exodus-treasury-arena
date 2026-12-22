'use client';

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useApi } from './use-api';

export type TreasuryRef = { id: string; name: string; owner: string };

/** Shape of GET /api/config (public, non-secret deployment data). */
export type ExodusConfig = {
  /** 'hosted' = public keyless demo (all writes signed by the visitor's wallet); 'local' = operator instance with server keys. */
  mode?: 'hosted' | 'local';
  network: string;
  rpcUrl: string;
  passphrase: string;
  arena: string;
  arenaAdmin: string;
  /** Arena v2 (recurring rounds). Markets ≥ firstMarket live here; players register and predict here. */
  arenaV2?: { id: string; firstMarket: number; firstMission: number; templates: { id: number; missionId: number; asset: string; label: string; durationSecs: number; requireTwoSources: boolean; length: 'short' | 'medium' | 'long' }[] } | null;
  treasuryWasmHash: string;
  usdcSac: string;
  treasuries: TreasuryRef[];
  baseRecipient: string;
  cctp: { tokenMessengerMinter?: string; [k: string]: unknown };
  explorer: { [k: string]: unknown };
};

const SELECTED_KEY = 'exodus.treasury';
const CUSTOM_KEY = 'exodus.customTreasuries';

// ---------------------------------------------------------------- localStorage store
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SELECTED_KEY || e.key === CUSTOM_KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}
function emit() {
  listeners.forEach((l) => l());
}
function readSelected(): string | null {
  try {
    return localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}
function readCustomRaw(): string {
  try {
    return localStorage.getItem(CUSTOM_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

type Ctx = {
  config: ExodusConfig | undefined;
  configError: string | undefined;
  configLoading: boolean;
  retryConfig: () => void;
  treasuries: TreasuryRef[];
  treasuryId: string | null;
  treasury: TreasuryRef | null;
  selectTreasury: (id: string) => void;
  addCustomTreasury: (t: TreasuryRef) => void;
};

const ConfigContext = createContext<Ctx | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, refresh } = useApi<ExodusConfig>('/api/config');
  const selected = useSyncExternalStore(subscribe, readSelected, () => null);
  const customRaw = useSyncExternalStore(subscribe, readCustomRaw, () => '[]');

  const treasuries = useMemo(() => {
    let custom: TreasuryRef[] = [];
    try {
      const parsed: unknown = JSON.parse(customRaw);
      if (Array.isArray(parsed)) custom = parsed.filter((t): t is TreasuryRef => !!t && typeof t.id === 'string');
    } catch {
      custom = [];
    }
    const base = data?.treasuries ?? [];
    const seen = new Set(base.map((t) => t.id));
    return [...base, ...custom.filter((t) => !seen.has(t.id))];
  }, [data, customRaw]);

  const treasuryId = selected && treasuries.some((t) => t.id === selected) ? selected : (treasuries[0]?.id ?? selected ?? null);
  const treasury = treasuries.find((t) => t.id === treasuryId) ?? null;

  const selectTreasury = useCallback((id: string) => {
    try {
      localStorage.setItem(SELECTED_KEY, id);
    } catch {}
    emit();
  }, []);

  const addCustomTreasury = useCallback((t: TreasuryRef) => {
    let list: TreasuryRef[] = [];
    try {
      list = JSON.parse(readCustomRaw()) as TreasuryRef[];
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
    if (!list.some((x) => x.id === t.id)) list.push(t);
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
      localStorage.setItem(SELECTED_KEY, t.id);
    } catch {}
    emit();
  }, []);

  const value: Ctx = {
    config: data,
    configError: error,
    configLoading: loading,
    retryConfig: refresh,
    treasuries,
    treasuryId,
    treasury,
    selectTreasury,
    addCustomTreasury,
  };
  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useExodus(): Ctx {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useExodus must be used inside ConfigProvider');
  return ctx;
}

/** True on the public keyless deployment: server-key (operator) actions are unavailable there. */
export function useHosted(): boolean {
  return useExodus().config?.mode === 'hosted';
}
