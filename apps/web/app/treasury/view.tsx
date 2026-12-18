'use client';

import type { TreasuryView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { domainName, links, shortAddr } from '@/lib/format';
import { EvmConnect, useEvmAddress } from '@/components/evm-connect';
import { TreasuryStats } from '@/components/treasury-summary';
import { AddExistingTreasury, AgentsPanel, CreateTreasuryForm, DepositForm, PolicyForm, RecipientsPanel, WithdrawForm } from '@/components/treasury-forms';
import { TreasurySelector } from '@/components/shell';
import { Addr, Callout, Card, Chip, EmptyState, ErrorState, ExtLink, KV, PageHeader, SkeletonRows } from '@/components/ui';

export function TreasuryPageView() {
  const { treasuryId } = useOrbit();
  const { address } = useWallet();
  const evm = useEvmAddress();
  const q = useApi<TreasuryView>(treasuryId ? `/api/treasury/${treasuryId}` : null, { interval: 10000 });
  const t = q.data;
  const isOwner = !!t && !!address && address === t.owner;

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Treasury" title={t?.name ?? 'Treasury'} actions={<TreasurySelector />}>
        The owner’s policy lives in the Soroban contract. Every change here is a transaction you sign; the contract validates it again.
      </PageHeader>

      {t && (
        <Callout role="status" tone={isOwner ? 'gold' : 'neutral'} title={isOwner ? 'You own this treasury' : 'Read-only view'}>
          {isOwner ? (
            'Owner controls are enabled. Every change is a transaction you sign; the contract validates it again.'
          ) : address ? (
            <>
              The connected wallet <span className="num">{shortAddr(address)}</span> is not the owner (<span className="num">{shortAddr(t.owner)}</span>). Switch to the owner wallet to change
              policy, recipients or agents — or deploy your own treasury below. Anyone may deposit.
            </>
          ) : (
            'Connect the owner wallet to manage this treasury, or connect any wallet to deploy your own. Browsing needs no wallet.'
          )}
        </Callout>
      )}

      {!treasuryId && <EmptyState title="No treasury selected">Create a treasury below or add an existing contract id.</EmptyState>}
      {q.error && !t && <ErrorState error={q.error} onRetry={q.refresh} what="the treasury" />}
      {q.loading && <SkeletonRows rows={4} />}

      {t && (
        <>
          <TreasuryStats t={t} />
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Configuration" eyebrow="On-chain">
              <dl>
                <KV k="Contract" v={<Addr value={t.id} href={t.explorerUrl || links.stellarContract(t.id)} n={6} />} />
                <KV k="Owner" v={<Addr value={t.owner} href={links.stellarAccount(t.owner)} n={6} />} />
                <KV k="USDC (SAC)" v={<Addr value={t.usdc} href={links.stellarContract(t.usdc)} n={6} />} />
                <KV k="Policy version" v={<span className="num">v{t.policy.version}</span>} />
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
                <KV k="Min interval" v={<span className="num">{t.policy.minIntervalSecs}s</span>} />
                <KV k="Proposal TTL" v={<span className="num">{t.policy.proposalTtlSecs}s</span>} />
              </dl>
              <p className="mt-3 text-xs text-fg-faint">
                Planned, not integrated: LayerZero and Axelar adapters. Only CCTP (Stellar ↔ Base Sepolia) is live.{' '}
                <ExtLink href={links.stellarContract(t.id)}>View contract ↗</ExtLink>
              </p>
            </Card>

            <Card title="Policy" eyebrow="Limits & approval threshold">
              <PolicyForm key={`${t.id}-${t.policy.version}`} t={t} isOwner={isOwner} />
            </Card>

            <Card title="Recipient allowlist" eyebrow="Where funds may go">
              <RecipientsPanel t={t} isOwner={isOwner} evmAddress={evm} />
              <div className="mt-4 border-t border-line pt-3">
                <p className="eyebrow mb-2">Base Sepolia address helper</p>
                <EvmConnect />
              </div>
            </Card>

            <Card title="Authorised agents" eyebrow="Who may propose">
              <AgentsPanel t={t} isOwner={isOwner} />
            </Card>

            <Card title="Deposit USDC" eyebrow="Fund the treasury">
              <DepositForm t={t} />
            </Card>

            <Card title="Withdraw" eyebrow="Owner only">
              <WithdrawForm t={t} isOwner={isOwner} />
            </Card>
          </div>
        </>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Create a new treasury" eyebrow="Deploy your own Guardian">
          <CreateTreasuryForm />
        </Card>
        <Card title="Add an existing treasury" eyebrow="Track by contract id">
          <AddExistingTreasury />
        </Card>
      </div>
    </div>
  );
}
