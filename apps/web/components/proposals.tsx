'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ProposalView } from '@orbit/core/view-types';
import { actionErrorMessage, apiPost, syncAndRefresh } from '@/lib/api';
import { treasury as tc } from '@/lib/contracts';
import { fmtUsdc, fmtUsdcExact, toBigInt } from '@/lib/format';
import { toast } from '@/lib/toast';
import { useTxRunner } from '@/lib/tx';
import { useWallet } from '@/lib/wallet';
import { ProposalStatusChip } from './status';
import { TxStatusLine } from './tx-status';
import { Addr, Button, Chip, ConfirmModal, cx, ExtLink } from './ui';
import { Ago } from './time';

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
      <p className="text-xs text-fg-faint">
        Only the treasury owner can {action}.{' '}
        <button type="button" className="link" onClick={() => void connect()} disabled={connecting}>
          Connect the owner wallet
        </button>
      </p>
    );
  return <p className="text-xs text-fg-faint">Read-only: the connected wallet is not this treasury’s owner, so it cannot {action}.</p>;
}

type ExecState = { phase: 'idle' | 'submitting' | 'submitted' | 'error'; error?: string };

/**
 * Owner actions (approve / reject) and the server-side Execute trigger.
 * Approve/reject are signed by the connected owner wallet. Execute is performed
 * by the agent key on the server; the contract re-checks policy at execution.
 * Execute is never retried automatically: a retry could duplicate a transfer.
 */
export function ProposalActions({ p, owner, compact }: { p: ProposalView; owner: string | null | undefined; compact?: boolean }) {
  const isOwner = useIsOwner(owner);
  const tx = useTxRunner();
  const [exec, setExec] = useState<ExecState>({ phase: 'idle' });
  const [confirm, setConfirm] = useState<'execute' | 'reject' | null>(null);

  const canDecide = p.status === 'AwaitingApproval';
  const canOwnerReject = p.status === 'AwaitingApproval' || p.status === 'Approved';
  const canExecute = p.status === 'Approved';

  const execute = async () => {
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

  return (
    <div className={cx('flex flex-col gap-2', compact ? '' : 'sm:items-end')} data-testid={`proposal-actions-${p.id}`}>
      <div className="flex flex-wrap gap-2">
        {canDecide && (
          <Button
            size="sm"
            variant="ok"
            disabled={!isOwner || tx.busy || !!tx.blocker}
            onClick={() => void tx.run(`Approve proposal #${p.id}`, (ctx, pr) => tc.approve(ctx, p.treasuryId, p.id, pr))}
          >
            Approve
          </Button>
        )}
        {canOwnerReject && (
          <Button size="sm" variant="danger" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => setConfirm('reject')}>
            Reject
          </Button>
        )}
        {canExecute && (
          <Button
            size="sm"
            variant="gold"
            loading={exec.phase === 'submitting'}
            disabled={exec.phase === 'submitted'}
            onClick={() => setConfirm('execute')}
            title="The Executor submits execute(); the contract re-checks the policy first."
          >
            {exec.phase === 'submitting' ? 'Submitting…' : exec.phase === 'submitted' ? 'Submitted — processing' : 'Execute'}
          </Button>
        )}
      </div>
      {(canDecide || canOwnerReject) && <OwnerGate isOwner={isOwner} blocker={tx.blocker} />}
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
        confirmLabel="Execute on testnet"
      >
        <p>
          The Executor calls <code className="num text-fg">execute</code> on the treasury contract, which re-checks the owner’s current policy, pause flag, balance and limits.
        </p>
        <dl className="inset mt-3 space-y-1 px-3 py-2.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-fg-faint">Amount</dt>
            <dd className="num text-fg">{fmtUsdcExact(p.amount)} USDC</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fg-faint">Route</dt>
            <dd className="text-fg">{p.kind === 'CctpBurn' ? `Stellar → ${p.destChain} (Circle CCTP)` : 'Stellar local transfer'}</dd>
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
            This burns testnet USDC on Stellar. Circle attests the burn, then the relayer mints on {p.destChain}. It is shown as Completed only after the mint is independently verified.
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

export function ProposalRow({ p, owner, showActions = true, dense }: { p: ProposalView; owner: string | null | undefined; showActions?: boolean; dense?: boolean }) {
  return (
    <li className={cx('flex flex-col gap-3', dense ? 'py-3.5' : 'py-4 sm:flex-row sm:items-start sm:justify-between')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/proposals/${p.id}`} className="font-medium text-fg transition-colors hover:text-champagne">
            Proposal #{p.id}
          </Link>
          <ProposalStatusChip status={p.status} reject={p.reject} />
          <KindChip p={p} />
          {p.explanationVerified && <Chip tone="ok">Reason hash ✓</Chip>}
        </div>
        <p className="mt-1.5 text-sm text-fg-muted">
          <span className="num text-fg">{fmtUsdc(p.amount, 7)} USDC</span> to <Addr value={p.recipient} n={5} /> on {p.destChain} · by {p.agentName}
        </p>
        {p.explanation?.summary && !dense && <p className="mt-1 line-clamp-2 text-sm text-fg-faint">{p.explanation.summary}</p>}
        {p.status === 'Rejected' && p.rejectText && <p className="mt-1 text-sm text-danger">Guardian: {p.rejectText}</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs text-fg-faint">
          {p.missionId > 0 && <span>Mission #{p.missionId} ·</span>}
          {p.marketId > 0 && (
            <span>
              <Link className="link" href={`/arena/${p.marketId}`}>
                Market #{p.marketId}
              </Link>{' '}
              ·
            </span>
          )}
          <span>
            created <Ago at={p.createdAt} />
          </span>
          {p.txs[0] && (
            <span>
              · <ExtLink href={p.txs[0].url}>tx ↗</ExtLink>
            </span>
          )}
        </p>
      </div>
      {showActions && <ProposalActions p={p} owner={owner} compact={dense} />}
    </li>
  );
}
