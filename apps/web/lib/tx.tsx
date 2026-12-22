'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { errorMessage, syncAndRefresh } from './api';
import { useExodus } from './config';
import type { TxContext, TxProgress, TxResult } from './contracts';
import { ContractCallError } from './contracts';
import { useWallet } from './wallet';

/**
 * Wallet-signed transaction lifecycle (Stellar):
 *   simulating (preparing) → signing (awaiting signature) → submitted (processing on the ledger) → confirmed
 *   'rejected' = the user declined in the wallet: nothing was submitted.
 *   'error'    = simulation or on-chain failure.
 * 'confirmed' is only set after the RPC reports the transaction as successful on-ledger.
 */
export type TxPhase = 'idle' | 'simulating' | 'signing' | 'submitted' | 'confirmed' | 'rejected' | 'error';

export const WALLET_REJECTED = 'Request was rejected in the wallet.';
export function isWalletRejection(msg: string): boolean {
  // wallet.tsx normalises every wallet-side decline to this exact sentence.
  return msg === WALLET_REJECTED;
}
export type TxRecord = { id: number; label: string; phase: TxPhase; hash?: string; error?: string; at: number };

type Ctx = {
  records: TxRecord[];
  push: (r: TxRecord) => void;
  update: (id: number, patch: Partial<TxRecord>) => void;
  dismiss: (id: number) => void;
};

const TxCtx = createContext<Ctx | null>(null);
let seq = 1;

export function TxProvider({ children }: { children: ReactNode }) {
  const [records, setRecords] = useState<TxRecord[]>([]);
  const push = useCallback((r: TxRecord) => setRecords((rs) => [r, ...rs].slice(0, 6)), []);
  const update = useCallback((id: number, patch: Partial<TxRecord>) => setRecords((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))), []);
  const dismiss = useCallback((id: number) => setRecords((rs) => rs.filter((r) => r.id !== id)), []);
  return <TxCtx.Provider value={{ records, push, update, dismiss }}>{children}</TxCtx.Provider>;
}

export function useTxLog() {
  const ctx = useContext(TxCtx);
  if (!ctx) throw new Error('useTxLog must be used inside TxProvider');
  return ctx;
}

/**
 * Run a wallet-signed transaction with full state tracking:
 * preconditions (wallet, network, config) → simulate → sign → submitted → confirmed,
 * then POST /api/sync and a global refetch.
 */
export function useTxRunner() {
  const { config } = useExodus();
  const wallet = useWallet();
  const log = useTxLog();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [hash, setHash] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  const blocker: string | null = !config
    ? 'Network configuration not loaded (API unavailable).'
    : !wallet.address
      ? 'Connect a Stellar wallet first.'
      : wallet.wrongNetwork
        ? 'Your wallet is on the wrong network. Switch it to Stellar Testnet.'
        : wallet.accountStatus === 'unfunded'
          ? 'Your testnet account is not funded yet. Use Friendbot first.'
          : null;

  const run = useCallback(
    async <T,>(label: string, fn: (ctx: TxContext, onProgress: TxProgress) => Promise<TxResult<T>>): Promise<TxResult<T> | null> => {
      if (!config || !wallet.address) {
        setError(!config ? 'Network configuration not loaded.' : 'Connect a Stellar wallet first.');
        setPhase('error');
        return null;
      }
      if (wallet.wrongNetwork) {
        setError('Your wallet is on the wrong network. Switch it to Stellar Testnet.');
        setPhase('error');
        return null;
      }
      const id = seq++;
      setError(undefined);
      setHash(undefined);
      setPhase('simulating');
      log.push({ id, label, phase: 'simulating', at: Date.now() });
      const onProgress: TxProgress = (p) => {
        setPhase(p.phase);
        if (p.hash) setHash(p.hash);
        log.update(id, { phase: p.phase, ...(p.hash ? { hash: p.hash } : {}) });
      };
      try {
        const res = await fn({ config, publicKey: wallet.address, signTransaction: wallet.signTransaction }, onProgress);
        setPhase('confirmed');
        setHash(res.hash);
        log.update(id, { phase: 'confirmed', hash: res.hash });
        void syncAndRefresh();
        return res;
      } catch (e) {
        const msg = errorMessage(e);
        const h = e instanceof ContractCallError ? e.hash : undefined;
        // A signature declined in the wallet happens before submission: nothing reached the network.
        const declined = !h && isWalletRejection(msg);
        const ph: TxPhase = declined ? 'rejected' : 'error';
        const text = declined ? 'Signature declined in the wallet. Nothing was submitted.' : msg;
        setError(text);
        setPhase(ph);
        if (h) setHash(h);
        log.update(id, { phase: ph, error: text, ...(h ? { hash: h } : {}) });
        return null;
      }
    },
    [config, wallet.address, wallet.wrongNetwork, wallet.signTransaction, log],
  );

  const reset = useCallback(() => {
    setPhase('idle');
    setError(undefined);
    setHash(undefined);
  }, []);

  const busy = phase === 'simulating' || phase === 'signing' || phase === 'submitted';
  return { run, phase, hash, error, busy, blocker, reset };
}
