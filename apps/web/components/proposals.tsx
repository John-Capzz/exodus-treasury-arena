'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ProposalView } from '@orbit/core/view-types';
import { apiPost, errorMessage, syncAndRefresh } from '@/lib/api';
import { treasury as tc } from '@/lib/contracts';
import { fmtUsdc, fmtUsdcExact, toBigInt } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { useWallet } from '@/lib/wallet';
import { ProposalStatusChip } from './status';
import { Addr, Button, Chip, cx, ExtLink, StellarTxLink } from './ui';
import { Ago } from './time';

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
  if (dust === BigInt(0)) return <p className="text-[11px] text-fg-faint">Whole CCTP units: nothing is left as dust.</p>;
  return (
    <p className="text-[11px] text-fg-faint">
      CCTP burns whole 6-decimal units: {fmtUsdcExact(a - dust)} USDC will be burned; {fmtUsdcExact(dust)} USDC dust stays in the treasury.
    </p>
  );
}

/**
 * Owner actions (approve / reject) and the server-side Execute trigger.
 * Approve/reject are signed by the connected owner wallet. Execute is performed
 * by the agent key on the server; the contract re-checks policy at execution.
 */
export function ProposalActions({ p, owner, compact }: { p: ProposalView; owner: string | null | undefined; compact?: boolean }) {
  const isOwner = useIsOwner(owner);
  const wallet = useWallet();
  const tx = useTxRunner();
  const [exec, setExec] = useState<{ busy: boolean; error?: string; done?: boolean }>({ busy: false });

  const canDecide = p.status === 'AwaitingApproval';
  const canOwnerReject = p.status === 'AwaitingApproval' || p.status === 'Approved';
  const canExecute = p.status === 'Approved';

  const execute = async () => {
    setExec({ busy: true });
    try {
      await apiPost<{ proposal: ProposalView }>(`/api/proposals/${p.id}/execute`, { treasury: p.treasuryId });
      setExec({ busy: false, done: true });
      await syncAndRefresh();
    } catch (e) {
      setExec({ busy: false, error: errorMessage(e) });
    }
  };

  if (!canOwnerReject && !canExecute) return null;

  return (
    <div className={cx('flex flex-col gap-2', compact ? '' : 'sm:items-end')}>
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
          <Button
            size="sm"
            variant="danger"
            disabled={!isOwner || tx.busy || !!tx.blocker}
            onClick={() => void tx.run(`Reject proposal #${p.id}`, (ctx, pr) => tc.reject(ctx, p.treasuryId, p.id, pr))}
          >
            Reject
          </Button>
        )}
        {canExecute && (
          <Button size="sm" variant="gold" disabled={exec.busy || exec.done} onClick={() => void execute()} title="The Executor submits execute(); the contract re-checks the policy first.">
            {exec.busy ? 'Executing…' : exec.done ? 'Execution submitted' : 'Execute'}
          </Button>
        )}
      </div>
      {(canDecide || canOwnerReject) && !isOwner && (
        <p className="text-[11px] text-fg-faint">
          {wallet.address ? 'Read-only: only the treasury owner can approve or reject.' : 'Connect the owner wallet to approve or reject.'}
        </p>
      )}
      {isOwner && tx.blocker && <p className="text-[11px] text-warn">{tx.blocker}</p>}
      <TxStatusLine tx={tx} />
      {exec.error && (
        <p role="alert" className="text-[11px] text-danger">
          Execute failed: {exec.error}
        </p>
      )}
    </div>
  );
}

export function TxStatusLine({ tx }: { tx: ReturnType<typeof useTxRunner> }) {
  if (tx.phase === 'idle') return null;
  return (
    <p role="status" className={cx('text-[11px]', tx.phase === 'error' ? 'text-danger' : tx.phase === 'confirmed' ? 'text-ok' : 'text-warn')}>
      {tx.phase === 'simulating' && 'Simulating…'}
      {tx.phase === 'signing' && 'Confirm in your wallet…'}
      {tx.phase === 'submitted' && 'Submitted, awaiting confirmation…'}
      {tx.phase === 'confirmed' && 'Confirmed.'}
      {tx.phase === 'error' && tx.error}
      {tx.hash && (
        <>
          {' '}
          <StellarTxLink hash={tx.hash} />
        </>
      )}
    </p>
  );
}

export function ProposalRow({ p, owner, showActions = true }: { p: ProposalView; owner: string | null | undefined; showActions?: boolean }) {
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/proposals/${p.id}`} className="font-medium text-fg hover:underline">
            Proposal #{p.id}
          </Link>
          <ProposalStatusChip status={p.status} reject={p.reject} />
          <KindChip p={p} />
          {p.explanationVerified && <Chip tone="ok">Reason hash ✓</Chip>}
        </div>
        <p className="mt-1 text-sm text-fg-muted">
          <span className="num text-fg">{fmtUsdc(p.amount, 7)} USDC</span> to <Addr value={p.recipient} n={5} /> on {p.destChain} · by {p.agentName}
        </p>
        {p.explanation?.summary && <p className="mt-1 line-clamp-2 text-xs text-fg-faint">{p.explanation.summary}</p>}
        {p.status === 'Rejected' && p.rejectText && <p className="mt-1 text-xs text-danger">Guardian: {p.rejectText}</p>}
        <p className="mt-1 text-[11px] text-fg-faint">
          {p.missionId > 0 && <>Mission #{p.missionId} · </>}
          {p.marketId > 0 && (
            <>
              <Link className="underline decoration-edge underline-offset-2 hover:text-fg" href={`/arena/${p.marketId}`}>
                Market #{p.marketId}
              </Link>{' '}
              ·{' '}
            </>
          )}
          created <Ago at={p.createdAt} />
          {p.txs[0] && (
            <>
              {' '}
              · <ExtLink href={p.txs[0].url}>tx ↗</ExtLink>
            </>
          )}
        </p>
      </div>
      {showActions && <ProposalActions p={p} owner={owner} />}
    </li>
  );
}

