'use client';

import { useState, useSyncExternalStore } from 'react';
import { errorMessage } from '@/lib/api';
import { BASE_SEPOLIA_CHAIN_ID } from '@/lib/evm';
import { links, shortAddr } from '@/lib/format';
import { Button, ExtLink } from './ui';

const KEY = 'orbit.evm';
const subs = new Set<() => void>();
function subscribe(cb: () => void) {
  subs.add(cb);
  return () => subs.delete(cb);
}
function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function write(v: string | null) {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {}
  subs.forEach((s) => s());
}

/** Address read from an injected EVM wallet (address only; ORBIT never asks it to sign). */
export function useEvmAddress(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

export function EvmConnect() {
  const addr = useEvmAddress();
  const [state, setState] = useState<{ busy: boolean; error?: string; chainId?: number }>({ busy: false });
  const connect = async () => {
    setState({ busy: true });
    try {
      const { connectEvm } = await import('@/lib/evm');
      const r = await connectEvm();
      write(r.address);
      setState({ busy: false, chainId: r.chainId });
    } catch (e) {
      setState({ busy: false, error: errorMessage(e) });
    }
  };
  return (
    <div className="space-y-2 text-sm">
      {addr ? (
        <div className="flex flex-wrap items-center gap-2">
          <ExtLink href={links.baseAddress(addr)} className="num">
            {shortAddr(addr, 6)} ↗
          </ExtLink>
          <Button size="sm" variant="ghost" onClick={() => write(null)}>
            Forget
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => void connect()} disabled={state.busy}>
          {state.busy ? 'Waiting for EVM wallet…' : 'Read address from EVM wallet'}
        </Button>
      )}
      {state.chainId !== undefined && state.chainId !== BASE_SEPOLIA_CHAIN_ID && (
        <p className="text-[11px] text-warn">Wallet is on chain {state.chainId}, not Base Sepolia ({BASE_SEPOLIA_CHAIN_ID}). The address is still valid on Base Sepolia.</p>
      )}
      {state.error && (
        <p role="alert" className="text-[11px] text-danger">
          {state.error}
        </p>
      )}
      <p className="text-[10px] text-fg-faint">Optional. Used only to fill a Base Sepolia recipient address; ORBIT never asks the EVM wallet to sign.</p>
    </div>
  );
}
