'use client';

import type { TreasuryView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { links, shortAddr } from '@/lib/format';
import { EvmConnect } from '@/components/evm-connect';
import { TreasurySelector } from '@/components/shell';
import { PauseControl } from '@/components/treasury-summary';
import { useTour } from '@/components/tour';
import { Addr, Button, Card, Chip, CopyButton, ErrorState, ExtLink, KV, PageHeader, SkeletonRows } from '@/components/ui';

export function SettingsView() {
  const w = useWallet();
  const tour = useTour();
  const { config, configError, configLoading, retryConfig, treasuryId } = useOrbit();
  const t = useApi<TreasuryView>(treasuryId ? `/api/treasury/${treasuryId}` : null, { interval: 15000 });
  const isOwner = !!w.address && t.data?.owner === w.address;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Settings" title="Wallet, treasury & network">
        ORBIT is testnet-only. Your wallet signs; ORBIT never holds keys. Selections are stored in this browser.
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Stellar wallet" eyebrow="Freighter (Varial) and other Stellar Wallets Kit wallets">
          {w.address ? (
            <div className="space-y-3">
              <dl>
                <KV
                  k="Account"
                  v={
                    <span className="inline-flex items-center gap-1">
                      <Addr value={w.address} href={links.stellarAccount(w.address)} n={8} />
                      <CopyButton value={w.address} />
                    </span>
                  }
                />
                <KV
                  k="Wallet network"
                  v={
                    w.walletPassphrase ? (
                      w.wrongNetwork ? (
                        <Chip tone="danger">Wrong network</Chip>
                      ) : (
                        <Chip tone="ok">Stellar Testnet</Chip>
                      )
                    ) : (
                      <span className="text-fg-faint">not reported by wallet</span>
                    )
                  }
                />
                <KV
                  k="Testnet account"
                  v={
                    w.accountStatus === 'funded' ? (
                      <Chip tone="ok">funded</Chip>
                    ) : w.accountStatus === 'unfunded' ? (
                      <span className="inline-flex flex-col items-end">
                          <Chip tone="warn">Not funded</Chip>
                          <ExtLink href={links.friendbot(w.address)} className="mt-1 text-xs">
                            Fund with Friendbot (free test XLM) ↗
                          </ExtLink>
                        </span>
                    ) : w.accountStatus === 'checking' ? (
                      'checking…'
                    ) : (
                      <span className="text-fg-faint">unknown</span>
                    )
                  }
                />
              </dl>
              {w.wrongNetwork && <p className="text-xs text-danger">Switch your wallet to Testnet (passphrase “Test SDF Network ; September 2015”). Signing is blocked until then.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" onClick={w.recheckAccount}>
                  Re-check account
                </Button>
                <Button size="sm" variant="danger" onClick={() => void w.disconnect()}>
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-fg-muted">No wallet connected. Everything is viewable read-only; connect to sign testnet transactions.</p>
              <Button variant="gold" onClick={() => void w.connect()} loading={w.connecting} data-testid="settings-connect">
                {w.connecting ? 'Connecting…' : 'Connect wallet'}
              </Button>
              <p className="text-sm text-fg-faint">
                No wallet installed? Get <ExtLink href="https://www.freighter.app">Freighter</ExtLink> and switch it to Testnet.
              </p>
            </div>
          )}
        </Card>

        <Card title="Selected treasury" eyebrow="Stored in this browser">
          <div className="space-y-4">
            <TreasurySelector />
            {t.data && (
              <dl>
                <KV k="Contract" v={<Addr value={t.data.id} href={links.stellarContract(t.data.id)} n={6} />} />
                <KV k="Owner" v={<Addr value={t.data.owner} href={links.stellarAccount(t.data.owner)} n={6} />} />
                <KV k="You are owner" v={isOwner ? <Chip tone="gold">yes</Chip> : 'no'} />
                <KV k="State" v={t.data.paused ? <Chip tone="danger">paused</Chip> : <Chip tone="ok">active</Chip>} />
              </dl>
            )}
            {t.error && !t.data && <ErrorState error={t.error} onRetry={t.refresh} what="the treasury" />}
            {t.data && (
              <div className="rounded-lg border border-danger/30 bg-danger-dim/20 p-3">
                <p className="mb-2 text-sm font-semibold text-danger">Emergency pause</p>
                <p className="mb-2 text-xs text-fg-muted">Immediately blocks all proposals and executions on-chain. Withdrawals remain available to the owner.</p>
                <PauseControl t={t.data} />
              </div>
            )}
          </div>
        </Card>

        <Card title="Network configuration" eyebrow="From /api/config">
          {configLoading && <SkeletonRows rows={5} />}
          {configError && !config && <ErrorState error={configError} onRetry={retryConfig} what="network configuration" />}
          {config && (
            <dl>
              <KV k="Network" v={<Chip tone="neutral">Stellar {config.network}</Chip>} />
              <KV k="RPC" v={<span className="num text-xs">{config.rpcUrl}</span>} />
              <KV k="Passphrase" v={<span className="text-xs">{config.passphrase}</span>} />
              <KV k="Arena contract" v={<Addr value={config.arena} href={links.stellarContract(config.arena)} n={6} />} />
              <KV k="Arena admin" v={<Addr value={config.arenaAdmin} href={links.stellarAccount(config.arenaAdmin)} n={6} />} />
              <KV k="USDC SAC" v={<Addr value={config.usdcSac} href={links.stellarContract(config.usdcSac)} n={6} />} />
              <KV k="Treasury wasm hash" v={<span className="num text-xs" title={config.treasuryWasmHash}>{shortAddr(config.treasuryWasmHash, 8)}</span>} />
              {config.treasuries.map((tr) => (
                <KV key={tr.id} k={tr.name} v={<Addr value={tr.id} href={links.stellarContract(tr.id)} n={6} />} />
              ))}
              {config.baseRecipient && <KV k="Demo Base recipient" v={<Addr value={config.baseRecipient} href={links.baseAddress(config.baseRecipient)} n={6} />} />}
              {Object.entries(config.cctp ?? {})
                .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
                .map(([k, v]) => (
                  <KV
                    key={k}
                    k={`CCTP ${k}`}
                    v={
                      typeof v === 'string' && /^C[A-Z2-7]{55}$/.test(v) ? (
                        <Addr value={v} href={links.stellarContract(v)} n={6} />
                      ) : typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v) ? (
                        <Addr value={v} href={links.baseAddress(v)} n={6} />
                      ) : (
                        <span className="num text-xs">{String(v)}</span>
                      )
                    }
                  />
                ))}
            </dl>
          )}
        </Card>

        <Card title="EVM wallet (optional)" eyebrow="Base Sepolia">
          <EvmConnect />
        </Card>

        <Card title="Guided tour" eyebrow="Onboarding" tour="settings-tour">
          <p className="text-sm text-fg-muted">
            A six-step walkthrough: treasury, Arena, the five agent roles, strategy approval and cross-chain execution. It runs once on your first visit; restart it any time here or with the{' '}
            <span className="num text-fg">?</span> button in the header.
          </p>
          <div className="mt-4">
            <Button variant="gold" onClick={tour.start} data-testid="restart-tour">
              Restart tour
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
