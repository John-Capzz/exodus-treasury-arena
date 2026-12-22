import type { MarketPhase, MarketStatus, ProposalStatus, Rank, TransferState, TransferView, RejectReason } from '@exodus-arena/core/view-types';
import { Chip, Dot, type Tone } from './ui';

export const PROPOSAL_LABEL: Record<ProposalStatus, string> = {
  Rejected: 'Rejected',
  AwaitingApproval: 'Awaiting approval',
  Approved: 'Approved',
  Executed: 'Executed',
  Cancelled: 'Cancelled',
  Expired: 'Expired',
};

export const PROPOSAL_TONE: Record<ProposalStatus, Tone> = {
  Rejected: 'danger',
  AwaitingApproval: 'warn',
  Approved: 'ok',
  Executed: 'base',
  Cancelled: 'muted',
  Expired: 'muted',
};

export function ProposalStatusChip({ status, reject }: { status: ProposalStatus; reject?: RejectReason }) {
  const byOwner = status === 'Rejected' && reject === 'Owner';
  const tone = PROPOSAL_TONE[status];
  return (
    <Chip tone={tone}>
      <Dot tone={tone} live={status === 'AwaitingApproval'} />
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
    return t.verified ? (
      <Chip tone="ok">
        <Dot tone="ok" /> Completed · verified
      </Chip>
    ) : (
      <Chip tone="warn">
        <Dot tone="warn" live /> Minted · verification pending
      </Chip>
    );
  }
  if (t.state === 'Failed')
    return (
      <Chip tone="danger">
        <Dot tone="danger" /> Failed
      </Chip>
    );
  if (t.state === 'AwaitingGas')
    return (
      <Chip tone="warn">
        <Dot tone="warn" live /> Awaiting gas
      </Chip>
    );
  return (
    <Chip tone="base">
      <Dot tone="base" live /> {TRANSFER_LABEL[t.state]}
    </Chip>
  );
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
  const tone = MARKET_TONE[status];
  return (
    <Chip tone={tone}>
      <Dot tone={tone} live={status === 'Open'} />
      {label}
    </Chip>
  );
}

const PHASE_TONE: Record<MarketPhase, Tone> = {
  Live: 'gold',
  'Opening soon': 'neutral',
  Closed: 'warn',
  'Awaiting resolution': 'warn',
  Resolved: 'ok',
  Disputed: 'danger',
  Cancelled: 'muted',
  Simulated: 'muted',
};

/** The visitor-facing lifecycle label (Live, Opening soon, Closed, Awaiting resolution, Resolved, Disputed, Cancelled, Simulated). */
export function MarketPhaseChip({ phase, simulated }: { phase: MarketPhase; simulated?: boolean }) {
  const tone = PHASE_TONE[phase];
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Chip tone={tone}>
        <Dot tone={tone} live={phase === 'Live'} />
        {phase}
      </Chip>
      {simulated && <Chip tone="muted">SIMULATED</Chip>}
    </span>
  );
}

export const PHASE_TEXT: Partial<Record<MarketPhase, string>> = {
  'Opening soon': 'The round has not opened yet.',
  Closed: 'Predictions are closed. The round settles from the oracle price recorded at its observation time.',
  'Awaiting resolution':
    'Predictions are closed and the observation time has passed. Anyone can call resolve: the contract reads the recorded oracle price for that time itself. If the price is missing or stale it stays unresolved and can be retried; after 24 h it can be voided and every stake refunded.',
  Disputed: 'The two oracle sources disagreed beyond the tolerance (or on the outcome), so the contract refused to pick an outcome. It can be retried; otherwise it is voided and refunded.',
  Cancelled: 'The round was voided because it could not be resolved honestly. Every committed point is refundable via claim.',
};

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
    <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-2.5 py-0.5 text-xs font-semibold text-coral-ink">
      <span aria-hidden className="flex items-end gap-[2px]">
        {RANK_ORDER.slice(0, 5).map((_, i) => (
          <span key={i} className={i <= lvl ? 'w-[3px] rounded-full bg-coral' : 'w-[3px] rounded-full bg-coral/25'} style={{ height: 5 + i * 1.5 }} />
        ))}
      </span>
      {rank}
    </span>
  );
}
