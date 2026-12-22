/**
 * Network configuration. Every address here was verified against an official
 * source on 2026-12-18 (see docs/cctp-integration-research.md and
 * research/technical-feasibility.md). Deployed EXODUS contract IDs live in
 * config/testnet.json, which deploy scripts write.
 */
export const STELLAR = {
  network: 'testnet',
  rpcUrl: process.env.STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org',
  horizonUrl: process.env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org',
  passphrase: 'Test SDF Network ; September 2015',
  friendbot: 'https://friendbot.stellar.org',
  explorerTx: (h: string) => `https://stellar.expert/explorer/testnet/tx/${h}`,
  explorerContract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
  explorerAccount: (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`,
} as const;

export const USDC = {
  /** Classic asset (Circle testnet issuer). */
  code: 'USDC',
  issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  /** Stellar Asset Contract for the asset above. */
  sac: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  decimals: 7,
} as const;

export const CCTP = {
  stellarDomain: 27,
  tokenMessengerMinter: 'CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP',
  messageTransmitter: 'CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY',
  cctpForwarder: 'CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ',
  irisBaseUrl: 'https://iris-api-sandbox.circle.com',
  /** Standard transfer. Fast (1000) is N/A with Stellar as source. */
  minFinalityThreshold: 2000,
} as const;

export const BASE_SEPOLIA = {
  name: 'Base Sepolia',
  chainId: 84532, // verified via eth_chainId on 2026-12-18 (0x14a34)
  domain: 6,
  rpcUrl: process.env.BASE_SEPOLIA_RPC_URL ?? 'https://sepolia.base.org',
  usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  tokenMessengerV2: '0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA',
  messageTransmitterV2: '0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275',
  explorerTx: (h: string) => `https://sepolia.basescan.org/tx/${h}`,
  explorerAddress: (a: string) => `https://sepolia.basescan.org/address/${a}`,
} as const;

export const ORACLES = {
  reflectorPulse: 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63',
  reflectorDecimals: 14,
  reflectorResolutionSecs: 300,
  redstone: {
    ETH: 'CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM',
    BTC: 'CA4ANRUJLWRNEY6JT46LP2O7YM2R7HJWYWWIQUPW3WQEYXTV7GHIPC3L',
  } as Record<string, string>,
  redstoneDecimals: 8,
} as const;

/** Destination chains EXODUS knows how to reach, keyed by CCTP domain. */
export const DOMAINS: Record<number, { name: string; kind: 'stellar' | 'evm' }> = {
  27: { name: 'Stellar Testnet', kind: 'stellar' },
  6: { name: 'Base Sepolia', kind: 'evm' },
};
