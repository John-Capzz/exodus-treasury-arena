'use client';

import type { ReactNode } from 'react';
import type { TreasuryView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { links, shortAddr } from '@/lib/format';
import { EvmConnect } from '@/components/evm-connect';
import { TreasurySelector } from '@/components/shell';
import { PauseControl } from '@/components/treasury-summary';
import { useTour } from '@/components/tour';
import { Icon, Planet, STAGES, StagePlanet, type IconName } from '@/components/glyphs';
import { Addr, Button, Card, Chip, CopyButton, ErrorState, ExtLink, KV, PageHeader, SkeletonRows } from '@/components/ui';

function Section({ id, icon, tint, title, sub, children }: { id: string; icon: IconName; tint: string; title: string; sub: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
      <div className="flex items-start gap-3 lg:flex-col">
        <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-lg ${tint}`}>
          <Icon name={icon} size={20} />
        </span>
        <div>
          <h2 id={id} className="text-[1.375rem] leading-tight font-medium tracking-[-0.02em]">
            {title}
          </h2>
          <p className="mt-1 text-sm text-fg-faint">{sub}</p>
        </div>
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

export function SettingsView() {
  const w = useWallet();
  const tour = useTour();
  const { config, configError, configLoading, retryConfig, treasuryId } = useExodus();
  const t = useApi<TreasuryView>(treasuryId ? `/api/treasury/${treasuryId}` : null, { interval: 15000 });
  const isOwner = !!w.address && t.data?.owner === w.address;

  return (
    <div>
      <PageHeader eyebrow="Settings" accent="cobalt" title="Wallet, treasury & network">
        EXODUS is testnet-only. Your wallet signs; EXODUS never holds keys. Selections are stored in this browser.
      </PageHeader>

      <div className="space-y-12 divide-y divide-line [&>*:not(:last-child)]:pb-12">
        {/* Wallet */}
        <Section id="s-wallet" icon="lock" tint="bg-cobalt-soft text-cobalt" title="Wallet" sub="Freighter and other Stellar Wallets Kit wallets. Base Sepolia is optional.">
          <Card title="Stellar wallet">
            {w.address ? (
              <div className="space-y-4">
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
                  <Button size="sm" variant="secondary" onClick={w.recheckAccount}>
                    Re-check account
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void w.disconnect()}>
                    Disconnect
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <Planet colors={['#4f7a68', '#1f4d3d']} icon="lock" size={56} ring className="mx-2" />
                <div className="min-w-0 flex-1 space-y-3">
                  <p className="text-sm text-fg-muted">No wallet connected. Everything is viewable read-only; connect to sign testnet transactions.</p>
                  <Button variant="gold" onClick={() => void w.connect()} loading={w.connecting} data-testid="settings-connect">
                    {w.connecting ? 'Connecting…' : 'Connect wallet'}
                  </Button>
                  <p className="text-sm text-fg-faint">
                    No wallet installed? Get <ExtLink href="https://www.freighter.app">Freighter</ExtLink> and switch it to Testnet.
                  </p>
                </div>
              </div>
            )}
          </Card>
          <Card title="EVM wallet (optional)" eyebrow="Base Sepolia">
            <EvmConnect />
          </Card>
        </Section>

        {/* Treasury */}
        <Section id="s-treasury" icon="vault" tint="bg-cobalt-soft text-cobalt" title="Treasury" sub="Which treasury EXODUS shows. Stored in this browser.">
          <Card title="Selected treasury">
            <div className="space-y-4">
              <TreasurySelector />
              {t.loading && <SkeletonRows rows={3} />}
              {t.data && (
                <dl>
                  <KV k="Contract" v={<Addr value={t.data.id} href={links.stellarContract(t.data.id)} n={6} />} />
                  <KV k="Owner" v={<Addr value={t.data.owner} href={links.stellarAccount(t.data.owner)} n={6} />} />
                  <KV k="You are owner" v={isOwner ? <Chip tone="ok">yes</Chip> : 'no'} />
                  <KV k="State" v={t.data.paused ? <Chip tone="danger">paused</Chip> : <Chip tone="ok">active</Chip>} />
                </dl>
              )}
              {t.error && !t.data && <ErrorState error={t.error} onRetry={t.refresh} what="the treasury" />}
            </div>
          </Card>
          {t.data && (
            <div className="flex flex-col gap-4 rounded-[1.25rem] border border-danger/20 bg-danger-dim/40 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
              <div className="max-w-md">
                <p className="font-display text-[1.125rem] font-medium text-danger">Emergency pause</p>
                <p className="mt-1 text-sm text-fg-muted">Immediately blocks all proposals and executions on-chain. Withdrawals remain available to the owner.</p>
              </div>
              <PauseControl t={t.data} />
            </div>
          )}
        </Section>

        {/* Tour */}
        <Section id="s-tour" icon="spark" tint="bg-coral-soft text-coral-ink" title="Guided tour" sub="A friendly one-minute introduction.">
          <section className="card overflow-hidden" data-tour="settings-tour" aria-label="Guided tour">
            <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="font-display text-[1.25rem] font-medium text-navy">Take the tour again</p>
                <p className="mt-1.5 text-sm text-fg-muted">
                  Six short stops: the treasury, the Arena, the agents, approvals and cross-chain execution. It runs once on your first visit; restart it any time here or with the{' '}
                  <span className="font-semibold text-navy">?</span> button in the header.
                </p>
                <div className="mt-5">
                  <Button variant="gold" onClick={tour.start} data-testid="restart-tour">
                    <Icon name="spark" size={16} />
                    Restart tour
                  </Button>
                </div>
              </div>
              <ol className="flex items-center gap-1.5" aria-hidden>
                {STAGES.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-1.5">
                    <StagePlanet id={s.id} size={i % 2 ? 30 : 36} />
                    {i < STAGES.length - 1 && <span className="h-0.5 w-2 rounded-full bg-edge sm:w-3" />}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </Section>

        {/* Network */}
        <Section id="s-network" icon="gear" tint="bg-ink-750 text-silver" title="Network & contracts" sub="Public deployment data from the API. Nothing secret.">
          <Card>
            {configLoading && <SkeletonRows rows={5} />}
            {configError && !config && <ErrorState error={configError} onRetry={retryConfig} what="network configuration" />}
            {config && (
              <dl className="grid gap-x-10 md:grid-cols-2">
                <KV k="Network" v={<Chip tone="neutral">Stellar {config.network}</Chip>} />
                <KV k="RPC" v={<span className="mono text-xs">{config.rpcUrl}</span>} />
                <KV k="Passphrase" v={<span className="text-xs">{config.passphrase}</span>} />
                <KV k="Arena contract" v={<Addr value={config.arena} href={links.stellarContract(config.arena)} n={6} />} />
                <KV k="Arena admin" v={<Addr value={config.arenaAdmin} href={links.stellarAccount(config.arenaAdmin)} n={6} />} />
                <KV k="USDC SAC" v={<Addr value={config.usdcSac} href={links.stellarContract(config.usdcSac)} n={6} />} />
                <KV
                  k="Treasury wasm hash"
                  v={
                    <span className="mono text-xs" title={config.treasuryWasmHash}>
                      {shortAddr(config.treasuryWasmHash, 8)}
                    </span>
                  }
                />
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
        </Section>
      </div>
    </div>
  );
}
