'use client';

import type { ReactNode } from 'react';
import type { TreasuryView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { domainName, fmtDuration, fmtUsdc, links, shortAddr } from '@/lib/format';
import { EvmConnect, useEvmAddress } from '@/components/evm-connect';
import { LimitsScale, TreasuryStats } from '@/components/treasury-summary';
import { AgentActivation } from '@/components/agent-activation';
import { AddExistingTreasury, AgentsPanel, CreateTreasuryForm, DepositForm, ManualProposalForm, PolicyForm, RecipientsPanel, WithdrawForm } from '@/components/treasury-forms';
import { TreasurySelector } from '@/components/shell';
import { Icon, type IconName } from '@/components/glyphs';
import { Addr, Callout, Card, Chip, EmptyState, ErrorState, ExtLink, KV, PageHeader, Skeleton } from '@/components/ui';

function SectionHead({ id, icon, tint, title, children }: { id: string; icon: IconName; tint: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-3.5">
      <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-lg ${tint}`}>
        <Icon name={icon} size={20} />
      </span>
      <div>
        <h2 id={id} className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
          {title}
        </h2>
        {children && <p className="mt-1 max-w-2xl text-sm text-fg-muted">{children}</p>}
      </div>
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div className="card grid overflow-hidden md:grid-cols-2" role="status" aria-label="Loading">
      <Skeleton className="h-56 rounded-none" />
      <div className="flex items-center gap-5 p-7">
        <Skeleton className="size-32 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-3 w-full" />
        </div>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function TreasuryPageView() {
  const { treasuryId, treasury: ref } = useExodus();
  const { address } = useWallet();
  const evm = useEvmAddress();
  const q = useApi<TreasuryView>(treasuryId ? `/api/treasury/${treasuryId}` : null, { interval: 10000 });
  const t = q.data;
  const isOwner = !!t && !!address && address === t.owner;

  return (
    <div className="space-y-14">
      <div>
        <PageHeader eyebrow="Treasury" accent="cobalt" title={ref?.name ?? t?.name ?? 'Treasury'} actions={<TreasurySelector />}>
          Your USDC, guarded by rules that live in the Soroban contract. Every change here is a transaction you sign, and the contract validates it again.
          {t && ref?.name && ref.name !== t.name && (
            <span className="mt-2 block text-sm text-fg-faint">
              On-chain name: “{t.name}” (fixed in the contract when it was deployed, before the project was renamed).
            </span>
          )}
        </PageHeader>

        {t && (
          <Callout role="status" tone={isOwner ? 'ok' : 'neutral'} title={isOwner ? 'You own this treasury' : 'Read-only view'} className="mb-6">
            {isOwner ? (
              'Owner controls are enabled. Every change is a transaction you sign; the contract validates it again.'
            ) : address ? (
              <>
                The connected wallet <span className="mono">{shortAddr(address)}</span> is not the owner (<span className="mono">{shortAddr(t.owner)}</span>). Switch to the owner wallet
                to change policy, recipients or agents — or deploy your own treasury below. Anyone may deposit.
              </>
            ) : (
              'Connect the owner wallet to manage this treasury, or connect any wallet to deploy your own. Browsing needs no wallet.'
            )}
          </Callout>
        )}

        {!treasuryId && <EmptyState title="No treasury selected">Create a treasury below or add an existing contract id.</EmptyState>}
        {q.error && !t && <ErrorState error={q.error} onRetry={q.refresh} what="the treasury" />}
        {q.loading && <HeroSkeleton />}
        {t && (
          <div className="animate-enter">
            {q.error && (
              <p className="mb-3 text-xs text-warn" role="status">
                Showing last known data — refresh failed: {q.error}
              </p>
            )}
            <TreasuryStats t={t} />
          </div>
        )}
      </div>

      {t && (
        <>
          {/* Rules */}
          <section aria-labelledby="rules-h">
            <SectionHead id="rules-h" icon="shield" tint="bg-mint-soft text-ok" title="The rules the Guardian enforces">
              Checked on-chain when an agent proposes and again at execution. Agents cannot bypass them; a UI bug cannot either.
            </SectionHead>
            <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
              <Card title="Where a proposal lands" eyebrow={`Policy v${t.policy.version}`}>
                <LimitsScale policy={t.policy} />
                <dl className="mt-6 border-t border-line pt-2">
                  <KV k="Daily limit" v={<span className="num font-semibold">{fmtUsdc(t.policy.dailyLimit)} USDC</span>} />
                  <KV k="Max CCTP fee" v={<span className="num">{fmtUsdc(t.policy.maxFee, 7)} USDC</span>} />
                  <KV k="Min interval" v={<span className="num">{t.policy.minIntervalSecs > 0 ? fmtDuration(t.policy.minIntervalSecs) : 'none'}</span>} />
                  <KV k="Proposal TTL" v={<span className="num">{fmtDuration(t.policy.proposalTtlSecs)}</span>} />
                  <KV
                    k="Allowed assets"
                    v={t.policy.allowedAssets.map((a) => (
                      <Chip key={a} tone="neutral">
                        {a === t.usdc ? 'USDC' : shortAddr(a)}
                      </Chip>
                    ))}
                  />
                  <KV
                    k="Allowed networks"
                    v={
                      <span className="inline-flex flex-wrap justify-end gap-1">
                        {t.policy.allowedDomains.map((d) => (
                          <Chip key={d} tone={d === 6 ? 'base' : 'neutral'}>
                            {domainName(d)}
                          </Chip>
                        ))}
                      </span>
                    }
                  />
                  <KV k="Contract" v={<Addr value={t.id} href={t.explorerUrl || links.stellarContract(t.id)} n={6} />} />
                  <KV k="Owner" v={<Addr value={t.owner} href={links.stellarAccount(t.owner)} n={6} />} />
                  <KV k="USDC (SAC)" v={<Addr value={t.usdc} href={links.stellarContract(t.usdc)} n={6} />} />
                </dl>
                <p className="mt-4 text-xs text-fg-faint">
                  Planned, not integrated: LayerZero and Axelar adapters. Only CCTP (Stellar ↔ Base Sepolia) is live.{' '}
                  <ExtLink href={links.stellarContract(t.id)}>View contract ↗</ExtLink>
                </p>
              </Card>

              <Card title="Change the policy" eyebrow="Owner only · signed in your wallet">
                <PolicyForm key={`${t.id}-${t.policy.version}`} t={t} isOwner={isOwner} />
              </Card>
            </div>
          </section>

          {/* Who and where */}
          <section aria-labelledby="who-h">
            <SectionHead id="who-h" icon="target" tint="bg-sky-soft text-sky-ink" title="Who may propose, and where money may go">
              Only allowlisted recipients can receive funds, and only authorised agents can propose.
            </SectionHead>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Card title="Recipient allowlist">
                <RecipientsPanel t={t} isOwner={isOwner} evmAddress={evm} />
                <div className="mt-5 border-t border-line pt-4">
                  <p className="mb-2 text-xs font-semibold text-fg-faint">Base Sepolia address helper</p>
                  <EvmConnect />
                </div>
              </Card>
              <Card title="Authorised agents">
                <AgentsPanel t={t} isOwner={isOwner} />
              </Card>
            </div>
            <div className="mt-6 scroll-mt-24" id="agent-activation-h">
              <Card title="Activate an agent on this treasury" eyebrow="Your agent key · Guardian-checked · you approve">
                <AgentActivation t={t} />
              </Card>
            </div>
            <div className="mt-6">
              <Card title="Propose as an agent" eyebrow="Manual · test the loop">
                <ManualProposalForm t={t} />
              </Card>
            </div>
          </section>

          {/* Funds */}
          <section aria-labelledby="funds-h">
            <SectionHead id="funds-h" icon="vault" tint="bg-cobalt-soft text-cobalt" title="Move funds">
              Anyone can deposit test USDC. Only the owner can withdraw, and that keeps working even while the treasury is paused.
            </SectionHead>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Card title="Deposit USDC">
                <DepositForm t={t} />
              </Card>
              <Card title="Withdraw" eyebrow="Owner only">
                <WithdrawForm t={t} isOwner={isOwner} />
              </Card>
            </div>
          </section>
        </>
      )}

      {/* Bring your own */}
      <section aria-labelledby="own-h">
        <SectionHead id="own-h" icon="rocket" tint="bg-coral-soft text-coral-ink" title="Run your own treasury">
          Deploy a fresh Guardian-protected treasury with your wallet as the owner, or track an existing one by contract id.
        </SectionHead>
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card title="Create a new treasury">
            <CreateTreasuryForm />
          </Card>
          <Card title="Add an existing treasury">
            <AddExistingTreasury />
          </Card>
        </div>
      </section>
    </div>
  );
}
