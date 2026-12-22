/**
 * Descriptive catalogue for the Arena v2 missions. The mission itself (id, title, kind, window,
 * cancelled flag) and every round live on-chain; this file only adds the plain-language text a
 * player needs: what the mission is, how it is won, and the published resolution rules.
 * Keyed by the slug recorded in config/testnet.json → arenaV2.missions.
 */
export type MissionCatalogEntry = {
  description: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  objective: string;
  objectiveKind: 'markets' | 'treasury';
  rewardXp: number;
  oracleSources: string[];
  resolutionRules: string[];
  featured?: boolean;
};

const ROUND_RULES = [
  'A round opens only after the contract itself reads a fresh Reflector price (at most 15 minutes old). That price is the opening reference and the threshold; nobody can change it.',
  'Predictions are accepted from opening until the close time; one prediction per player per round; points are virtual and non-redeemable.',
  'At close time T the contract reads Reflector\'s recorded price for T (5-minute slot, at most 10 minutes from T). A later price is never used.',
  'YES wins only if the price at T is strictly above the opening reference.',
  'If the price for T is missing or stale, the round is Unresolved and can be retried; if it can never be read, it is voided after 24 h and every stake is refunded.',
];

export const MISSION_CATALOG: Record<string, MissionCatalogEntry> = {
  'eth-price': {
    description: 'Call the next move of ETH/USD. A 30-minute sprint for quick play and a 24-hour round that needs two independent oracles to agree.',
    category: 'Market forecast',
    difficulty: 'Easy',
    objective: 'Predict YES or NO on ETH rounds. Correct calls earn XP; accuracy over 5+ resolved forecasts sets your rank.',
    objectiveKind: 'markets',
    rewardXp: 25,
    oracleSources: ['Reflector Pulse (SEP-40) ETH', 'RedStone ETH (24-hour round only)'],
    resolutionRules: [
      ...ROUND_RULES,
      'Two-oracle round: RedStone\'s latest price must be written within 6 h of T, deviate at most 1% from Reflector and agree on the outcome. Otherwise the round is Disputed (or Unresolved) and refunded if it can never agree.',
    ],
    featured: true,
  },
  'btc-direction': {
    description: 'Will Bitcoin finish a 4-hour window above where it started? A single-oracle round, labelled as such.',
    category: 'Market forecast',
    difficulty: 'Medium',
    objective: 'Predict the direction of BTC/USD over 4 hours.',
    objectiveKind: 'markets',
    rewardXp: 25,
    oracleSources: ['Reflector Pulse (SEP-40) BTC — single source'],
    resolutionRules: [...ROUND_RULES, 'Single-source round: resolved from Reflector only (RedStone\'s testnet BTC feed updates too rarely for a 4-hour window).'],
  },
  'stellar-market': {
    description: 'Stellar\'s own asset: will XLM/USD finish a 2-hour session above its opening reference?',
    category: 'Market forecast',
    difficulty: 'Medium',
    objective: 'Predict the direction of XLM/USD over 2 hours.',
    objectiveKind: 'markets',
    rewardXp: 25,
    oracleSources: ['Reflector Pulse (SEP-40) XLM — single source (no RedStone XLM feed on testnet)'],
    resolutionRules: [...ROUND_RULES, 'Single-source round: resolved from Reflector only.'],
  },
  'cross-chain-strategy': {
    description: 'Run the full loop on your own treasury: activate an agent, let it propose a CCTP rebalance to Base Sepolia, pass the Guardian and approve it yourself.',
    category: 'Treasury strategy',
    difficulty: 'Hard',
    objective: 'On your own EXODUS treasury, execute an agent proposal tagged with this mission that burns testnet USDC through Circle CCTP.',
    objectiveKind: 'treasury',
    rewardXp: 50,
    oracleSources: ['Treasury contract events (proposal_created, executed)', 'Circle CCTP attestation API', 'Base Sepolia mint receipt'],
    resolutionRules: [
      'Completed when a proposal with mission_id = this mission is Executed on your treasury with a CCTP burn.',
      'The cross-chain transfer counts as COMPLETED only after the Base Sepolia mint is verified independently.',
      'A forecast never triggers a transfer: you approve and execute with your own wallet.',
    ],
  },
  'treasury-risk': {
    description: 'Prove the safety rails: let the Guardian refuse an over-limit agent proposal, or pause your treasury and watch every proposal fail.',
    category: 'Risk management',
    difficulty: 'Easy',
    objective: 'On your own EXODUS treasury, have a proposal tagged with this mission rejected by the on-chain Guardian or by you.',
    objectiveKind: 'treasury',
    rewardXp: 30,
    oracleSources: ['Treasury contract events (proposal_created with a rejection reason, proposal_status, paused)'],
    resolutionRules: [
      'Completed when a proposal with mission_id = this mission is Rejected on your treasury (Guardian rule or owner rejection).',
      'Rejected stays rejected: a rejected proposal can never be executed.',
    ],
  },
};
