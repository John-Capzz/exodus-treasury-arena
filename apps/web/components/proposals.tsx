'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ProposalStatus, ProposalView } from '@exodus-arena/core/view-types';
import { actionErrorMessage, apiPost, syncAndRefresh } from '@/lib/api';
import { treasury as tc } from '@/lib/contracts';
import { fmtUsdc, fmtUsdcExact, toBigInt } from '@/lib/format';
import { toast } from '@/lib/toast';
import { useHosted } from '@/lib/config';
import { useTxRunner } from '@/lib/tx';
import { useWallet } from '@/lib/wallet';
import { Icon, RolePlanet, type IconName } from './glyphs';
import { ProposalStatusChip } from './status';
import { TxStatusLine } from './tx-status';
import { Addr, Button, ButtonLink, Chip, ConfirmModal, cx, ExtLink } from './ui';
import { Ago, Countdown } from './time';

export { TxStatusLine };

export function useIsOwner(owner: string | null | undefined): boolean {
  const { address } = useWallet();
  return !!address && !!owner && address === owner;
}

export function KindChip({ p }: { p: Pick<ProposalView, 'kind' | 'destChain'> }) {
  return p.kind === 'CctpBurn' ? <Chip tone="base">CCTP → {p.destChain}</Chip> : <Chip tone="neutral">Local transfer</Chip>;
}

/** Dust note: CCTP burns whole 6-decimal units; the 7th decimal stays in the treasury. */
export function DustNote({ p }: { p: Pick<ProposalView, 'kind' | 'amount'> }) {
  if (p.kind !== 'CctpBurn') return null;
  const a = toBigInt(p.amount);
  const dust = a % BigInt(10);
  if (dust === BigInt(0)) return <p className="text-xs text-fg-faint">Whole CCTP units: nothing is left as dust.</p>;
  return (
    <p className="text-xs text-fg-faint">
      CCTP burns whole 6-decimal units: {fmtUsdcExact(a - dust)} USDC will be burned; {fmtUsdcExact(dust)} USDC dust stays in the treasury.
    </p>
  );
}

/** Explains why owner controls are disabled. */
export function OwnerGate({ isOwner, blocker, action = 'approve or reject' }: { isOwner: boolean; blocker: string | null; action?: string }) {
  const { address, connect, connecting } = useWallet();
  if (isOwner) return blocker ? <p className="text-xs text-warn">{blocker}</p> : null;
  if (!address)
    return (
      <p className="flex items-start gap-1.5 text-xs text-fg-faint">
        <Icon name="lock" size={14} className="mt-[1px]" />
        <span>
          Only the treasury owner can {action}.{' '}
          <button type="button" className="link font-semibold" onClick={() => void connect()} disabled={connecting}>
            Connect the owner wallet
          </button>
        </span>
      </p>
    );
  return (
    <p className="flex items-start gap-1.5 text-xs text-fg-faint">
      <Icon name="lock" size={14} className="mt-[1px]" />
      <span>Read-only: the connected wallet is not this treasury’s owner, so it cannot {action}.</span>
    </p>
  );
}

type ExecState = { phase: 'idle' | 'submitting' | 'submitted' | 'error'; error?: string };

/**
 * Owner actions (approve / reject) and the server-side Execute trigger.
 * Approve/reject are signed by the connected owner wallet. Execute is performed
 * by the agent key on the server; the contract re-checks policy at execution.
 * Execute is never retried automatically: a retry could duplicate a transfer.
 *
 * `layout="panel"` renders full-width, deliberate buttons for the decision room.
 */
export function ProposalActions({ p, owner, compact, layout }: { p: ProposalView; owner: string | null | undefined; compact?: boolean; layout?: 'inline' | 'panel' }) {
  const isOwner = useIsOwner(owner);
  const hosted = useHosted();
  const tx = useTxRunner();
  const [exec, setExec] = useState<ExecState>({ phase: 'idle' });
  const [confirm, setConfirm] = useState<'execute' | 'reject' | null>(null);
  const panel = layout === 'panel';

  const canDecide = p.status === 'AwaitingApproval';
  const canOwnerReject = p.status === 'AwaitingApproval' || p.status === 'Approved';
  const canExecute = p.status === 'Approved';

  // The owner executes with their own wallet signature; otherwise (local instance only) the server Executor uses the agent key.
  const ownerExecutes = isOwner;
  const serverExecutor = !isOwner && !hosted;
  const execute = async () => {
    if (ownerExecutes) {
      const r = await tx.run(`Execute proposal #${p.id}`, (ctx, pr) => tc.execute(ctx, p.treasuryId, p.id, pr));
      // The contract may still turn it into Rejected/Expired at execution time; the indexed status is shown after refresh.
      if (r) toast({ tone: 'neutral', title: `Execute #${p.id} confirmed on Stellar`, body: p.kind === 'CctpBurn' ? 'If the Guardian passed it, USDC was burned; Circle attests next. Completed only once the Base mint is verified.' : 'The contract re-checked the policy at execution; the proposal status refreshes from chain.', href: { url: `/proposals/${p.id}`, label: 'Open proposal' } });
      return;
    }
    if (exec.phase === 'submitting' || exec.phase === 'submitted') return;
    setExec({ phase: 'submitting' });
    try {
      await apiPost<{ proposal: ProposalView }>(`/api/proposals/${p.id}/execute`, { treasury: p.treasuryId });
      setExec({ phase: 'submitted' });
      toast({
        tone: 'neutral',
        title: `Proposal #${p.id} sent to the Executor`,
        body: p.kind === 'CctpBurn' ? 'Track the burn → Circle attestation → Base mint. It is only Completed once the mint is verified.' : 'The contract re-checked the policy before transferring.',
        href: { url: `/proposals/${p.id}`, label: 'Open proposal' },
      });
      await syncAndRefresh();
    } catch (e) {
      const msg = actionErrorMessage(e);
      setExec({ phase: 'error', error: msg });
      toast({ tone: 'danger', title: `Execute #${p.id} failed`, body: msg }, 9000);
    }
  };

  if (!canOwnerReject && !canExecute) return null;
  const size = panel ? 'lg' : 'sm';
  const full = panel ? 'w-full' : undefined;

  return (
    <div className={cx('flex flex-col gap-2.5', !panel && !compact && 'sm:items-end')} data-testid={`proposal-actions-${p.id}`}>
      <div className={cx('flex gap-2', panel ? 'flex-col' : 'flex-wrap')}>
        {canDecide && (
          <Button
            size={size}
            variant="ok"
            className={full}
            disabled={!isOwner || tx.busy || !!tx.blocker}
            onClick={() => void tx.run(`Approve proposal #${p.id}`, (ctx, pr) => tc.approve(ctx, p.treasuryId, p.id, pr))}
          >
            <Icon name="check" size={panel ? 18 : 15} strokeWidth={2.25} />
            Approve
          </Button>
        )}
        {canExecute && ownerExecutes && (
          <Button
            size={size}
            variant="gold"
            className={full}
            disabled={tx.busy || !!tx.blocker}
            onClick={() => setConfirm('execute')}
            title="Your wallet signs execute(); the contract re-checks the policy first."
          >
            <Icon name="rocket" size={panel ? 18 : 15} />
            Execute
          </Button>
        )}
        {canExecute && serverExecutor && (
          <Button
            size={size}
            variant="gold"
            className={full}
            loading={exec.phase === 'submitting'}
            disabled={exec.phase === 'submitted'}
            onClick={() => setConfirm('execute')}
            title="Local operator instance: the Executor submits execute() with the agent key; the contract re-checks the policy first."
          >
            {exec.phase === 'idle' || exec.phase === 'error' ? <Icon name="rocket" size={panel ? 18 : 15} /> : null}
            {exec.phase === 'submitting' ? 'Submitting…' : exec.phase === 'submitted' ? 'Submitted — processing' : 'Execute via Executor'}
          </Button>
        )}
        {canExecute && !ownerExecutes && !serverExecutor && (
          <Button size={size} variant="gold" className={full} disabled title="On the public demo only the treasury owner can execute, by signing with their wallet.">
            <Icon name="lock" size={panel ? 18 : 15} />
            Execute (owner only)
          </Button>
        )}
        {canOwnerReject && (
          <Button size={size} variant="danger" className={full} disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => setConfirm('reject')}>
            <Icon name="cross" size={panel ? 18 : 15} strokeWidth={2.25} />
            Reject
          </Button>
        )}
      </div>
      {(canDecide || canOwnerReject) && <OwnerGate isOwner={isOwner} blocker={tx.blocker} action={canExecute ? 'execute or reject' : 'approve or reject'} />}
      {canExecute && !isOwner && hosted && (
        <p className="text-xs text-fg-faint">Public demo: no server keys here, so the agent Executor does not run. The owner executes by signing with their wallet.</p>
      )}
      <TxStatusLine tx={tx} />
      {exec.phase === 'submitted' && (
        <p role="status" className="text-xs text-warn">
          Submitted to the Executor. Status updates come from the indexer — {p.kind === 'CctpBurn' ? 'burn, attestation and mint follow' : 'awaiting ledger confirmation'}.
        </p>
      )}
      {exec.phase === 'error' && (
        <p role="alert" className="max-w-md text-xs text-danger">
          Execute failed: {exec.error} Nothing is retried automatically.
        </p>
      )}

      <ConfirmModal
        open={confirm === 'execute'}
        onClose={() => setConfirm(null)}
        onConfirm={() => void execute()}
        title={`Execute proposal #${p.id}?`}
        confirmLabel={ownerExecutes ? 'Sign execute on testnet' : 'Execute on testnet'}
      >
        <p>
          {ownerExecutes ? 'Your wallet signs' : 'The Executor (agent key, local operator instance) submits'} <code className="mono text-navy">execute</code> on the treasury contract, which re-checks the owner’s current policy, pause flag, balance and limits.
        </p>
        <dl className="inset mt-4 space-y-2 px-4 py-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-fg-faint">Amount</dt>
            <dd className="num font-semibold text-navy">{fmtUsdcExact(p.amount)} USDC</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fg-faint">Route</dt>
            <dd className="text-right text-navy">{p.kind === 'CctpBurn' ? `Stellar → ${p.destChain} (Circle CCTP)` : 'Stellar local transfer'}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fg-faint">Recipient</dt>
            <dd>
              <Addr value={p.recipient} n={6} />
            </dd>
          </div>
        </dl>
        {p.kind === 'CctpBurn' && (
          <p className="mt-3 text-xs text-fg-faint">
            This burns testnet USDC on Stellar. Circle attests the burn, then a relayer mints on {p.destChain} (the operator’s local relayer; the public demo never submits mints). It is shown as Completed only after the mint is independently verified.
            Execution is never retried automatically.
          </p>
        )}
      </ConfirmModal>

      <ConfirmModal
        open={confirm === 'reject'}
        onClose={() => setConfirm(null)}
        onConfirm={() => void tx.run(`Reject proposal #${p.id}`, (ctx, pr) => tc.reject(ctx, p.treasuryId, p.id, pr))}
        title={`Reject proposal #${p.id}?`}
        confirmLabel="Sign rejection"
        variant="danger"
      >
        <p>
          Your wallet will ask you to sign an owner rejection. It is recorded on-chain and counts against {p.agentName}’s compliance score (owner rejections count half).
        </p>
      </ConfirmModal>
    </div>
  );
}

// ---------------------------------------------------------------- presentation

const STATUS_BADGE: Record<ProposalStatus, { icon: IconName; cls: string }> = {
  AwaitingApproval: { icon: 'approve', cls: 'bg-warn-dim text-warn' },
  Approved: { icon: 'check', cls: 'bg-mint-soft text-ok' },
  Executed: { icon: 'rocket', cls: 'bg-sky-soft text-sky-ink' },
  Rejected: { icon: 'cross', cls: 'bg-danger-dim text-danger' },
  Expired: { icon: 'clock', cls: 'bg-ink-750 text-fg-faint' },
  Cancelled: { icon: 'cross', cls: 'bg-ink-750 text-fg-faint' },
};

/** Round status badge used at the start of proposal rows. */
export function ProposalBadge({ status, size = 40 }: { status: ProposalStatus; size?: number }) {
  const b = STATUS_BADGE[status];
  return (
    <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full', b.cls)} style={{ width: size, height: size }}>
      <Icon name={b.icon} size={Math.round(size * 0.48)} strokeWidth={2} />
    </span>
  );
}

export function ProposalRow({ p, owner, showActions = true, dense }: { p: ProposalView; owner: string | null | undefined; showActions?: boolean; dense?: boolean }) {
  return (
    <li className={cx('flex flex-col gap-3', dense ? 'py-4' : 'py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6')}>
      <div className="flex min-w-0 flex-1 gap-3.5">
        <ProposalBadge status={p.status} size={dense ? 36 : 42} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <Link href={`/proposals/${p.id}`} className="font-display text-[1.0625rem] font-medium tracking-[-0.01em] text-navy transition-colors hover:text-cobalt">
              <span className="num">{fmtUsdc(p.amount, 7)}</span> USDC <span className="text-fg-faint">→</span> {p.destChain}
            </Link>
            <ProposalStatusChip status={p.status} reject={p.reject} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted">
            <Link href={`/proposals/${p.id}`} className="font-semibold text-fg-muted hover:text-cobalt">
              Proposal #{p.id}
            </Link>
            <span aria-hidden>·</span>
            <span>by {p.agentName}</span>
            <span aria-hidden>·</span>
            <span>
              to <Addr value={p.recipient} n={5} />
            </span>
          </p>
          {p.explanation?.summary && !dense && <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-fg-faint">{p.explanation.summary}</p>}
          {p.status === 'Rejected' && p.rejectText && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-danger">
              <Icon name="shield" size={16} className="mt-0.5" />
              <span>Guardian: {p.rejectText}</span>
            </p>
          )}
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-faint">
            <KindChip p={p} />
            {p.explanationVerified && <Chip tone="ok">Reason hash ✓</Chip>}
            {p.missionId > 0 && <span>Mission #{p.missionId}</span>}
            {p.marketId > 0 && (
              <Link className="link" href={`/arena/${p.marketId}`}>
                Market #{p.marketId}
              </Link>
            )}
            <span>
              created <Ago at={p.createdAt} />
            </span>
            {p.txs[0] && <ExtLink href={p.txs[0].url}>tx ↗</ExtLink>}
          </p>
        </div>
      </div>
      {showActions && (
        <div className={cx(dense ? 'pl-[50px]' : 'sm:shrink-0')}>
          <ProposalActions p={p} owner={owner} compact={dense} />
        </div>
      )}
    </li>
  );
}

/**
 * Decision card for the approval queue: what, how much, where, who and why at a glance.
 * Approve / reject happen in the decision room, where the full reasoning and policy are shown.
 */
export function ApprovalCard({ p, owner }: { p: ProposalView; owner: string | null | undefined }) {
  const waiting = p.status === 'AwaitingApproval';
  return (
    <article className="card flex h-full flex-col p-5 sm:p-6" aria-labelledby={`ap-${p.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ProposalStatusChip status={p.status} reject={p.reject} />
        {waiting && p.expiresAt > 0 && (
          <span className="flex items-center gap-1 text-xs font-medium text-fg-faint">
            <Icon name="clock" size={14} />
            <Countdown to={p.expiresAt} prefix="expires in" past="expired" />
          </span>
        )}
      </div>

      <h3 id={`ap-${p.id}`} className="mt-5 flex items-baseline gap-2">
        <span className="figure text-[2.25rem] text-navy">{fmtUsdc(p.amount, 7)}</span>
        <span className="font-sans text-base font-semibold text-fg-faint">USDC</span>
        <span className="sr-only"> · proposal #{p.id}</span>
      </h3>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt-soft px-2.5 py-1 font-semibold text-cobalt">
          <span aria-hidden className="size-2 rounded-full bg-cobalt" /> Stellar treasury
        </span>
        <Icon name="arrow" size={16} className="text-fg-faint" />
        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold', p.kind === 'CctpBurn' ? 'bg-sky-soft text-sky-ink' : 'bg-ink-750 text-silver')}>
          <span aria-hidden className={cx('size-2 rounded-full', p.kind === 'CctpBurn' ? 'bg-sky' : 'bg-silver-dim')} /> {p.destChain}
        </span>
      </div>
      <p className="mt-2 text-xs text-fg-faint">
        Recipient <Addr value={p.recipient} n={6} />
      </p>

      <div className="mt-5 flex gap-3 border-t border-line pt-4">
        <RolePlanet id="strategist" size={34} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">
            {p.agentName} proposes <span className="font-normal text-fg-faint">· #{p.id}</span>
          </p>
          {p.explanation?.summary ? (
            <p className="mt-0.5 line-clamp-3 text-sm text-fg-muted">{p.explanation.summary}</p>
          ) : (
            <p className="mt-0.5 text-sm text-fg-faint">Only the on-chain reason hash is known for this proposal.</p>
          )}
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Checks">
        {p.reject === 'None' && (
          <li>
            <Chip tone="ok">
              <Icon name="shield" size={13} /> Guardian passed
            </Chip>
          </li>
        )}
        {p.explanationVerified && (
          <li>
            <Chip tone="ok">Reason hash ✓</Chip>
          </li>
        )}
        {p.needsOwner && (
          <li>
            <Chip tone="warn">Above approval threshold</Chip>
          </li>
        )}
      </ul>

      <div className="mt-auto pt-5">
        {waiting ? (
          <ButtonLink href={`/proposals/${p.id}`} variant="gold" className="w-full">
            Review & decide
            <Icon name="arrow" size={16} />
          </ButtonLink>
        ) : (
          <div className="space-y-3">
            <ProposalActions p={p} owner={owner} compact />
            <ButtonLink href={`/proposals/${p.id}`} variant="secondary" size="sm">
              Open decision room
            </ButtonLink>
          </div>
        )}
      </div>
    </article>
  );
}
