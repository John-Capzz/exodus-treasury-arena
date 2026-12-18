import type { MarketStatus, ProposalStatus, Rank, TransferState, TransferView, RejectReason } from '@orbit/core/view-types';
import { Chip, type Tone } from './ui';

export const PROPOSAL_LABEL: Record<ProposalStatus, string> = {
  Rejected: 'Rejected',
  AwaitingApproval: 'Awaiting approval',
  Approved: 'Approved',
  Executed: 'Executed',
  Cancelled: 'Cancelled',
  Expired: 'Expired',
};

const PROPOSAL_TONE: Record<ProposalStatus, Tone> = {
  Rejected: 'danger',
  AwaitingApproval: 'warn',
  Approved: 'ok',
  Executed: 'neutral',
  Cancelled: 'muted',
  Expired: 'muted',
};

export function ProposalStatusChip({ status, reject }: { status: ProposalStatus; reject?: RejectReason }) {
  const byOwner = status === 'Rejected' && reject === 'Owner';
  return (
    <Chip tone={PROPOSAL_TONE[status]}>
      {status === 'Rejected' ? (byOwner ? 'Rejected by owner' : 'Rejected by Guardian') : PROPOSAL_LABEL[status]}
    </Chip>
  );
}

/** Plain-language explanation for each on-chain Guardian rule. */
export const REJECT_TEXT: Record<RejectReason, string> = {
  None: 'Every policy rule passed.',
  Paused: 'The treasury is paused: no proposals or executions are allowed.',
  SourceChain: 'Source chain is not Stellar.',
  Asset: 'The asset is not on the allowed-assets list.',
  Amount: 'Amount too small (CCTP needs at least 10 stroops).',
  CapPerTx: 'Amount exceeds the per-transaction cap.',
  CapDaily: 'Amount would exceed the daily spending limit.',
  Destination: 'Destination chain is not allowed by the policy.',
  Recipient: 'Recipient is not on the allowlist for that destination.',
  Fee: 'Max fee exceeds the policy or is too large relative to the amount.',
  Balance: 'The treasury balance is insufficient.',
  Interval: 'Too soon after the previous execution (minimum interval).',
  Expired: 'The proposal expired before it was approved or executed.',
  Owner: 'The human owner rejected it.',
};

export const TRANSFER_STEPS: TransferState[] = ['Created', 'Approved', 'Burning', 'Burned', 'AttestationPending', 'Attested', 'Minting', 'Completed'];

export const TRANSFER_LABEL: Record<TransferState, string> = {
  Created: 'Created',
  Approved: 'Approved',
  Burning: 'Burning',
  Burned: 'Burned',
  AttestationPending: 'Attestation pending',
  Attested: 'Attested',
  AwaitingGas: 'Awaiting gas',
  Minting: 'Minting',
  Completed: 'Completed',
  Failed: 'Failed',
};

/** "Completed" is only shown when the destination mint was independently verified. */
export function TransferStateChip({ t }: { t: Pick<TransferView, 'state' | 'verified'> }) {
  if (t.state === 'Completed') {
    return t.verified ? <Chip tone="ok">Completed · verified</Chip> : <Chip tone="warn">Minted · verification pending</Chip>;
  }
  if (t.state === 'Failed') return <Chip tone="danger">Failed</Chip>;
  if (t.state === 'AwaitingGas') return <Chip tone="warn">Awaiting gas</Chip>;
  return <Chip tone="base">{TRANSFER_LABEL[t.state]}</Chip>;
}

const MARKET_TONE: Record<MarketStatus, Tone> = {
  Open: 'ok',
  Closed: 'warn',
  Resolved: 'neutral',
  Disputed: 'danger',
  Unresolved: 'warn',
  Void: 'muted',
};

export function MarketStatusChip({ status }: { status: MarketStatus }) {
  const label = status === 'Closed' ? 'Closed · awaiting resolution' : status;
  return <Chip tone={MARKET_TONE[status]}>{label}</Chip>;
}

export const MARKET_STATUS_TEXT: Partial<Record<MarketStatus, string>> = {
  Closed: 'Predictions are closed. The market resolves once both oracles report fresh, agreeing prices after the resolve time.',
  Disputed: 'The two oracle sources disagreed beyond the tolerance, so the contract refused to pick an outcome. No one wins or loses on bad data.',
  Unresolved: 'At least one oracle price was missing or stale at resolution time. The contract will not resolve on stale data; a later attempt may succeed.',
  Void: 'The market was voided. All committed points are refundable via claim.',
};

const RANK_ORDER: Rank[] = ['Recruit', 'Operator', 'Specialist', 'Strategist', 'Commander', 'Apex'];

export function RankBadge({ rank }: { rank: Rank }) {
  const lvl = RANK_ORDER.indexOf(rank);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-gold/30 bg-gold-dim/50 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-gold">
      <span aria-hidden className="flex gap-0.5">
        {RANK_ORDER.slice(0, 5).map((_, i) => (
          <span key={i} className={i <= lvl ? 'h-2 w-0.5 rounded-sm bg-gold' : 'h-2 w-0.5 rounded-sm bg-gold/20'} />
        ))}
      </span>
      {rank}
    </span>
  );
}
