'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage } from './api';
import { useExodus } from './config';

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
const CONNECTED_FLAG = 'exodus.wallet';

type KitModule = typeof import('@creit.tech/stellar-wallets-kit');

let kitPromise: Promise<KitModule> | null = null;
/** Load and initialise Stellar Wallets Kit once, in the browser only. */
function loadKit(): Promise<KitModule> {
  if (!kitPromise) {
    kitPromise = (async () => {
      const mod = await import('@creit.tech/stellar-wallets-kit');
      const { defaultModules } = await import('@creit.tech/stellar-wallets-kit/modules/utils');
      mod.StellarWalletsKit.init({
        modules: defaultModules(),
        network: mod.Networks.TESTNET,
        theme: {
          ...mod.SwkAppLightTheme,
          background: '#ffffff',
          'background-secondary': '#fbf8f1',
          primary: '#2b45e0',
          'primary-foreground': '#ffffff',
          border: '#ece6da',
          'border-radius': '16px',
          'font-family': 'inherit',
        },
        authModal: { showInstallLabel: true, hideUnsupportedWallets: false },
      });
      return mod;
    })().catch((e) => {
      kitPromise = null;
      throw e;
    });
  }
  return kitPromise;
}

export type AccountStatus = 'unknown' | 'checking' | 'funded' | 'unfunded';

type WalletCtx = {
  address: string | null;
  connecting: boolean;
  error: string | null;
  walletPassphrase: string | null;
  wrongNetwork: boolean;
  accountStatus: AccountStatus;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  recheckAccount: () => void;
  signTransaction: (xdr: string, opts?: { networkPassphrase?: string; address?: string }) => Promise<{ signedTxXdr: string; signerAddress?: string }>;
};

const Ctx = createContext<WalletCtx | null>(null);

function normaliseWalletError(e: unknown): string {
  const msg = errorMessage(e);
  if (/reject|declin|denied|cancel/i.test(msg)) return 'Request was rejected in the wallet.';
  if (/not (installed|available)|no wallet/i.test(msg)) return 'Wallet extension not found. Install Freighter (Varial) or another Stellar wallet.';
  return msg;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const { config } = useExodus();
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletPassphrase, setWalletPassphrase] = useState<string | null>(null);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('unknown');
  const [accountNonce, setAccountNonce] = useState(0);
  const unsub = useRef<(() => void)[]>([]);

  const expectedPassphrase = config?.passphrase ?? TESTNET_PASSPHRASE;

  const attachListeners = useCallback((mod: KitModule) => {
    unsub.current.forEach((u) => u());
    unsub.current = [
      mod.StellarWalletsKit.on(mod.KitEventType.STATE_UPDATED, (ev) => {
        setAddress(ev.payload.address ?? null);
        if (ev.payload.networkPassphrase) setWalletPassphrase(ev.payload.networkPassphrase);
      }),
      mod.StellarWalletsKit.on(mod.KitEventType.DISCONNECT, () => {
        setAddress(null);
        setWalletPassphrase(null);
      }),
    ];
  }, []);

  const readNetwork = useCallback(async (mod: KitModule) => {
    try {
      const n = await mod.StellarWalletsKit.getNetwork();
      setWalletPassphrase(n.networkPassphrase);
    } catch {
      // Some wallets cannot report their network; signing passes the passphrase explicitly.
    }
  }, []);

  // Restore a previous session without prompting.
  useEffect(() => {
    let cancelled = false;
    let flag: string | null = null;
    try {
      flag = localStorage.getItem(CONNECTED_FLAG);
    } catch {}
    if (!flag) return;
    (async () => {
      try {
        const mod = await loadKit();
        if (cancelled) return;
        attachListeners(mod);
        const { address: a } = await mod.StellarWalletsKit.getAddress();
        if (cancelled) return;
        setAddress(a || null);
        await readNetwork(mod);
      } catch {
        // Session not restorable; user can connect again.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attachListeners, readNetwork]);

  useEffect(() => () => unsub.current.forEach((u) => u()), []);

  // Is the account funded on testnet? (Read-only RPC call.)
  useEffect(() => {
    if (!address || !config?.rpcUrl) return;
    let cancelled = false;
    (async () => {
      setAccountStatus('checking');
      try {
        const { rpc } = await import('@stellar/stellar-sdk');
        const server = new rpc.Server(config.rpcUrl);
        await server.getAccount(address);
        if (!cancelled) setAccountStatus('funded');
      } catch (e) {
        if (cancelled) return;
        setAccountStatus(/not found|404/i.test(errorMessage(e)) ? 'unfunded' : 'unknown');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address, config?.rpcUrl, accountNonce]);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      const mod = await loadKit();
      attachListeners(mod);
      const { address: a } = await mod.StellarWalletsKit.authModal();
      setAddress(a);
      try {
        localStorage.setItem(CONNECTED_FLAG, '1');
      } catch {}
      await readNetwork(mod);
    } catch (e) {
      const msg = normaliseWalletError(e);
      // Closing the modal is not an error worth shouting about.
      if (!/closed|dismiss/i.test(msg)) setError(msg);
    } finally {
      setConnecting(false);
    }
  }, [attachListeners, readNetwork]);

  const disconnect = useCallback(async () => {
    try {
      const mod = await loadKit();
      await mod.StellarWalletsKit.disconnect();
    } catch {}
    try {
      localStorage.removeItem(CONNECTED_FLAG);
    } catch {}
    setAddress(null);
    setWalletPassphrase(null);
    setAccountStatus('unknown');
  }, []);

  const signTransaction = useCallback<WalletCtx['signTransaction']>(
    async (xdr, opts) => {
      const mod = await loadKit();
      try {
        return await mod.StellarWalletsKit.signTransaction(xdr, {
          networkPassphrase: opts?.networkPassphrase ?? expectedPassphrase,
          address: opts?.address ?? address ?? undefined,
        });
      } catch (e) {
        throw new Error(normaliseWalletError(e));
      }
    },
    [address, expectedPassphrase],
  );

  const recheckAccount = useCallback(() => setAccountNonce((n) => n + 1), []);

  const value: WalletCtx = {
    address,
    connecting,
    error,
    walletPassphrase,
    wrongNetwork: !!address && !!walletPassphrase && walletPassphrase !== expectedPassphrase,
    accountStatus: address ? accountStatus : 'unknown',
    connect,
    disconnect,
    recheckAccount,
    signTransaction,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider');
  return ctx;
}
