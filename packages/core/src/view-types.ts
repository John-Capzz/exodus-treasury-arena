/**
 * API data contract between the EXODUS backend (route handlers) and the web UI.
 * Amounts: USDC stroops as decimal strings (7 decimals). Prices: USD as numbers
 * for display only (never used for policy). Timestamps: unix seconds.
 *
 * Evidence levels are explicit so the UI can never present something stronger
 * than what is proven:
 *   'onchain'   – read from a Stellar/Base transaction or contract state
 *   'offchain'  – computed by EXODUS from on-chain data (e.g. reputation)
 *   'simulated' – not real; must carry a visible SIMULATED badge
 */
export type Evidence = 'onchain' | 'offchain' | 'simulated';

export type TxRef = { chain: 'stellar' | 'base-sepolia'; hash: string; url: string; label?: string };

export type PolicyView = {
  maxPerTx: string;
  dailyLimit: string;
  approvalThreshold: string;
  allowedAssets: string[];
  allowedDomains: number[];
  minIntervalSecs: number;
  maxFee: string;
  proposalTtlSecs: number;
  version: number;
};

export type RecipientView =
  | { kind: 'stellar'; address: string; allowed: boolean; label: string }
  | { kind: 'remote'; domain: number; chain: string; address: string; bytes32: string; allowed: boolean; label: string };

export type TreasuryView = {
  id: string;
  name: string;
  owner: string;
  usdc: string;
  balance: string; // stroops
  spentToday: string;
  paused: boolean;
  policy: PolicyView;
  agents: { address: string; active: boolean }[];
  recipients: RecipientView[];
  explorerUrl: string;
};

export type ProposalStatus = 'Rejected' | 'AwaitingApproval' | 'Approved' | 'Executed' | 'Cancelled' | 'Expired';
export type RejectReason =
  | 'None' | 'Paused' | 'SourceChain' | 'Asset' | 'Amount' | 'CapPerTx' | 'CapDaily' | 'Destination'
  | 'Recipient' | 'Fee' | 'Balance' | 'Interval' | 'Expired' | 'Owner';

export type ProposalView = {
  id: number;
  treasuryId: string;
  agent: string;
  agentName: string;
  kind: 'LocalTransfer' | 'CctpBurn';
  amount: string;
  destDomain: number;
  destChain: string;
  recipient: string; // display form (G…/C… or 0x…)
  missionId: number;
  marketId: number; // signal_ref
  reasonHash: string;
  status: ProposalStatus;
  /** Status stored on-chain. Differs from `status` only when `lapsed`. */
  onChainStatus?: ProposalStatus;
  /** Past expires_at while still AwaitingApproval/Approved on-chain: no funds can move; the contract marks it Expired on the next approve/execute. */
  lapsed?: boolean;
  reject: RejectReason;
  rejectText: string; // plain-language Guardian explanation
  needsOwner: boolean;
  policyVersion: number;
  createdAt: number;
  expiresAt: number;
  executedAt: number;
  explanation?: StrategyExplanation; // off-chain reasoning whose sha256 == reasonHash
  explanationVerified: boolean; // sha256(explanation) matched on-chain reason_hash
  transfer?: TransferView;
  txs: TxRef[];
};

export type StrategyExplanation = {
  agent: string;
  persona: string;
  strategy: 'HOLD' | 'REBALANCE_OUT' | 'LOCAL_PAY';
  summary: string;
  factors: { name: string; value: string; effect: string }[];
  risks: string[];
  signals: string[]; // signal ids used
  /** The market outcome this strategy assumes (used for SignalAlignment scoring). */
  assumes?: { marketId: number; outcome: boolean } | null;
  missionId: number;
  marketId: number;
  createdAt: number;
};

/** CCTP lifecycle (explicit states, never collapsed). */
export type TransferState =
  | 'Created' | 'Approved' | 'Burning' | 'Burned' | 'AttestationPending' | 'Attested'
  | 'AwaitingGas' | 'Minting' | 'Completed' | 'Failed';

export type TransferView = {
  id: string; // stellar burn tx hash
  proposalId: number;
  treasuryId: string;
  sourceChain: 'Stellar Testnet';
  destChain: string;
  destDomain: number;
  asset: 'USDC';
  amount: string; // stroops requested
  burned: string; // stroops burned (dust removed)
  recipient: string;
  state: TransferState;
  nonce?: string;
  attestationStatus?: string;
  sourceTx?: TxRef;
  destTx?: TxRef;
  verified: boolean; // destination mint independently verified
  feeExecuted?: string; // CCTP protocol fee actually charged (6 decimals), from the attested message
  error?: string;
  updatedAt: number;
  history: { state: TransferState; at: number; note?: string }[];
};

export type OracleReading = {
  source: 'Reflector' | 'RedStone';
  contract: string;
  asset: string;
  price: number; // USD
  timestamp: number;
  ageSecs: number;
  fresh: boolean;
  network: 'stellar-testnet';
};

export type SignalView = {
  id: string;
  kind: 'oracle' | 'consensus' | 'movement' | 'agreement';
  asset: string;
  value: string;
  source: string;
  timestamp: number;
  freshness: 'fresh' | 'stale' | 'missing';
  reliability: string; // e.g. "2 sources agree within 0.12%"
  evidence: Evidence;
};

export type MarketStatus = 'Open' | 'Closed' | 'Resolved' | 'Disputed' | 'Unresolved' | 'Void';

/** What a visitor sees: derived from on-chain status + time. 'Simulated' is reserved for non-chain demo data. */
export type MarketPhase = 'Live' | 'Opening soon' | 'Closed' | 'Awaiting resolution' | 'Resolved' | 'Disputed' | 'Cancelled' | 'Simulated';

export type MarketView = {
  id: number;
  /** Which arena contract holds the market: v1 (fixed, admin-created, historical) or v2 (recurring rounds). */
  arena: 'v1' | 'v2';
  arenaId: string;
  phase: MarketPhase;
  /** v2 only: the round template and the opening reference read on-chain when the round opened. */
  template?: { id: number; label: string; length: 'short' | 'medium' | 'long'; durationSecs: number };
  opening?: { reflectorPrice: number; reflectorTs: number; redstonePrice: number | null; redstoneTs: number | null; openedBy: string; tx?: TxRef };
  rewardPoints: number;
  missionId: number;
  question: string;
  asset: string;
  strikeUsd: number;
  comparator: 'Above' | 'Below';
  open: number;
  close: number;
  resolveAt: number;
  status: MarketStatus; // 'Closed' = past close, not yet resolved
  outcome: boolean | null;
  stats: {
    yesPoints: number;
    noPoints: number;
    yesCount: number;
    noCount: number;
    participants: number;
    pointsYesPct: number; // share of committed points on YES
    participantsYesPct: number; // share of participants on YES
    consensus: 'YES' | 'NO' | 'SPLIT';
    confidence: number; // |pointsYesPct-50|*2, 0..100 — strength of agreement, NOT a probability
    disagreement: number; // 100 - confidence
  };
  oracle: {
    requireTwoSources: boolean;
    toleranceBps: number;
    maxStalenessSecs: number;
    maxSkewSecs: number;
    lastCheck: string;
    snapshot: null | { reflectorPrice: number; reflectorTs: number; redstonePrice: number; redstoneTs: number; deviationBps: number; sources: number };
  };
  live: OracleReading[]; // current readings for context
  myPrediction?: { yes: boolean; points: number; claimed: boolean } | null;
  txs: TxRef[];
};

export type MissionKind = 'MarketForecast' | 'TreasuryStrategy' | 'CrossChainExecution' | 'AgentReliability' | 'RiskManagement';

export type MissionStatus = 'Created' | 'Published' | 'Upcoming' | 'Active' | 'Completed' | 'Expired' | 'Cancelled';

export type MissionView = {
  id: number;
  title: string;
  kind: MissionKind;
  start: number;
  end: number;
  status: MissionStatus;
  marketIds: number[];
  proposalIds: number[];
  rewardXp: number;
  /** v1 missions are historical evidence; v2 missions are the live, recurring programme. */
  arena: 'v1' | 'v2';
  slug?: string;
  description?: string;
  category?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  /** How the mission is won, in plain words. */
  objective?: string;
  resolutionRules?: string[];
  oracleSources?: string[];
  /** Market missions: the recurring round templates. Objective missions: none. */
  templates?: { id: number; label: string; length: 'short' | 'medium' | 'long'; durationSecs: number; asset: string; requireTwoSources: boolean; liveMarketId: number | null; active: boolean }[];
  /** Off-chain objective missions (verified from the user's own treasury events). */
  objectiveKind?: 'markets' | 'treasury';
  featured?: boolean;
};

export type Rank = 'Recruit' | 'Operator' | 'Specialist' | 'Strategist' | 'Commander' | 'Apex';

export type AgentView = {
  id: string;
  name: string;
  role: string; // persona description
  style: 'careful' | 'aggressive';
  address: string;
  active: boolean;
  rank: Rank;
  reputation: number; // 0..1000
  provisional: boolean;
  components: { compliance: number; executionSuccess: number; signalAlignment: number; costEfficiency: number; failureHandling: number };
  penalties: number;
  stats: { proposals: number; rejectedByGuardian: number; rejectedByOwner: number; executed: number; completedTransfers: number; failures: number };
  lastDecision?: { at: number; strategy: string; summary: string; proposalId?: number };
  achievements?: AchievementView[];
  formula?: string;
};

export type ForecasterView = {
  address: string;
  xp: number;
  rank: Rank;
  points: number;
  resolved: number;
  correct: number;
  accuracy: number | null; // null until >= 5 resolved
  provisional?: boolean; // fewer than 5 resolved forecasts
  streak: number;
  achievements: AchievementView[];
  /** Registered in the arena where play happens now (v2). Players of the original arena re-register once. */
  registered?: boolean;
};

export type AchievementView = { id: string; name: string; description: string; earnedAt: number; evidence: TxRef | null };

export type AuditEvent = {
  id: string;
  at: number;
  type:
    | 'proposal_created' | 'proposal_rejected' | 'proposal_approved' | 'proposal_owner_rejected' | 'proposal_executed'
    | 'proposal_expired' | 'proposal_cancelled' | 'policy_set' | 'paused' | 'unpaused' | 'recipient_set' | 'agent_set'
    | 'withdrawn' | 'cctp_burn' | 'cctp_attested' | 'cctp_minted' | 'cctp_failed' | 'market_created' | 'predicted'
    | 'market_resolved' | 'scored' | 'agent_decision' | 'signal';
  title: string;
  detail: string;
  actor?: string;
  proposalId?: number;
  marketId?: number;
  missionId?: number;
  tx?: TxRef;
  evidence: Evidence;
};

export type OverviewView = {
  network: { stellar: 'testnet'; rpcOk: boolean; latestLedger: number; baseSepoliaOk: boolean };
  contracts: { arena: string; treasuryWasmHash: string; arenaUrl: string };
  treasury: TreasuryView | null;
  pending: ProposalView[];
  recentProposals: ProposalView[];
  transfers: TransferView[];
  markets: MarketView[];
  missions: MissionView[];
  agents: AgentView[];
  signals: SignalView[];
  alerts: { level: 'info' | 'warn' | 'danger'; text: string }[];
  relayer: { address: string; ethBalanceWei: string; canMint: boolean };
  /** Worker / indexer health (absent on older servers). */
  system?: { mode?: 'hosted' | 'local'; lastIndexAt: number | null; agentLoop: 'paused' | 'active'; agentMinutes: number; workerSeenAt: number | null };
};
