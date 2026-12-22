// CCTP relayer state machine: idempotency, validation and recovery, with Iris and Base mocked.
// The attested message is the REAL Phase 1 burn message (1 USDC → 0x04D9…58DF on Base Sepolia).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/proof-b-burn.json' with { type: 'json' };

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-relayer-')), 'test.sqlite');

const iris = vi.hoisted(() => ({ fetchIrisMessages: vi.fn() }));
const evm = vi.hoisted(() => ({
  isNonceUsed: vi.fn(),
  receiveOnBase: vi.fn(),
  verifyBaseMint: vi.fn(),
  findMintTxByNonce: vi.fn(),
  getBalance: vi.fn(),
  getTransactionReceipt: vi.fn(),
}));
vi.mock('../src/cctp/iris.ts', () => iris);
vi.mock('../src/cctp/evm.ts', () => ({
  isNonceUsed: evm.isNonceUsed,
  receiveOnBase: evm.receiveOnBase,
  verifyBaseMint: evm.verifyBaseMint,
  findMintTxByNonce: evm.findMintTxByNonce,
  relayerAccount: () => ({ address: '0x04D9e253D821DF2329aF690790c108eF003b58DF' }),
  basePublic: () => ({ getBalance: evm.getBalance, getTransactionReceipt: evm.getTransactionReceipt }),
}));

const { advance, relayOnce } = await import('../src/relayer.ts');
const { getDb, kv } = await import('../src/db.ts');
type Row = Parameters<typeof advance>[0];

const BURN = '93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c';
const NONCE = '0x124374d89f7eed521f54ad6d75e701b8305cd86b4b1e2c82df1008c8c5e6c107';
const RECIPIENT = '0x04d9e253d821df2329af690790c108ef003b58df';
const MINT_TX = '0x' + 'ab'.repeat(32);
const attested = { message: fixture.message, eventNonce: NONCE, attestation: '0xdeadbeef', cctpVersion: 2, status: 'complete' };

function insert(over: Partial<Row> = {}): Row {
  const db = getDb();
  db.exec('DELETE FROM transfers');
  const r = {
    id: BURN, treasury: 'CTEST', proposal_id: 1, dest_domain: 6, amount: '10000000', burned: '10000000', recipient: RECIPIENT,
    state: 'Burned', nonce: null, message: null, attestation: null, attestation_status: null, dest_tx: null, verified: 0, error: null,
    updated_at: 0, history: '[]', ...over,
  } as Row;
  db.prepare(`INSERT INTO transfers (id, treasury, proposal_id, dest_domain, amount, burned, recipient, state, nonce, message, attestation, attestation_status, dest_tx, verified, error, updated_at, history)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(r.id, r.treasury, r.proposal_id, r.dest_domain, r.amount, r.burned, r.recipient, r.state, r.nonce, r.message, r.attestation, r.attestation_status, r.dest_tx, r.verified, r.error, r.updated_at, r.history);
  return r;
}
const load = () => getDb().prepare('SELECT * FROM transfers WHERE id = ?').get(BURN) as Row;

beforeEach(() => {
  vi.resetAllMocks();
  kv.set('relayer_backoff_until', '0');
  evm.getBalance.mockResolvedValue(10n ** 17n);
  evm.isNonceUsed.mockResolvedValue(false);
  evm.receiveOnBase.mockResolvedValue(MINT_TX);
  evm.getTransactionReceipt.mockResolvedValue(null);
  evm.verifyBaseMint.mockResolvedValue({ ok: true, status: 'success', blockNumber: 1n });
  evm.findMintTxByNonce.mockResolvedValue(null);
});

describe('relayer', () => {
  it('keyless (hosted) mode tracks the attestation but never submits a mint', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    await advance(insert(), { submit: false });
    expect(load().state).toBe('Attested');
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('keyless mode still verifies a mint someone else already submitted', async () => {
    evm.isNonceUsed.mockResolvedValue(true);
    evm.findMintTxByNonce.mockResolvedValue(MINT_TX);
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(insert({ state: 'Attested', nonce: NONCE, message: fixture.message, attestation: '0xdeadbeef' }), { submit: false });
    expect(load()).toMatchObject({ state: 'Completed', dest_tx: MINT_TX, verified: 1 });
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('waits while Iris has not indexed the burn', async () => {
    iris.fetchIrisMessages.mockResolvedValue(null);
    await advance(insert());
    expect(load().state).toBe('AttestationPending');
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('waits while the attestation is pending', async () => {
    iris.fetchIrisMessages.mockResolvedValue([{ ...attested, status: 'pending_confirmations', attestation: 'PENDING' }]);
    await advance(insert());
    expect(load()).toMatchObject({ state: 'AttestationPending', nonce: NONCE });
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('happy path: attested → one receiveMessage → verified Completed', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    await advance(insert());
    expect(load()).toMatchObject({ state: 'Minting', dest_tx: MINT_TX, nonce: NONCE });
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(load());
    expect(load()).toMatchObject({ state: 'Completed', verified: 1 });
    expect(evm.receiveOnBase).toHaveBeenCalledTimes(1);
    expect(evm.verifyBaseMint).toHaveBeenCalledWith(MINT_TX, RECIPIENT, 1_000_000n);
    // Completed transfers are never touched again
    await relayOnce();
    expect(evm.receiveOnBase).toHaveBeenCalledTimes(1);
  });

  it('restart while Minting: verifies the persisted tx, never resubmits', async () => {
    evm.getTransactionReceipt.mockResolvedValue(null);
    await advance(insert({ state: 'Minting', nonce: NONCE, message: fixture.message, attestation: '0x01', dest_tx: MINT_TX }));
    expect(load().state).toBe('Minting');
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(load());
    expect(load().state).toBe('Completed');
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('nonce already used on Base: locates the existing mint instead of resubmitting', async () => {
    evm.isNonceUsed.mockResolvedValue(true);
    evm.findMintTxByNonce.mockResolvedValue(MINT_TX);
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(insert({ state: 'Attested', nonce: NONCE, message: fixture.message, attestation: '0x01' }));
    expect(load()).toMatchObject({ state: 'Completed', dest_tx: MINT_TX, verified: 1 });
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('nonce used but mint tx not found yet: stays Minting, never resubmits', async () => {
    evm.isNonceUsed.mockResolvedValue(true);
    await advance(insert({ state: 'Attested', nonce: NONCE, message: fixture.message, attestation: '0x01' }));
    expect(load()).toMatchObject({ state: 'Minting', dest_tx: null });
    await advance(load());
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('no gas: waits in AwaitingGas without submitting', async () => {
    evm.getBalance.mockResolvedValue(0n);
    await advance(insert({ state: 'Attested', nonce: NONCE, message: fixture.message, attestation: '0x01' }));
    expect(load().state).toBe('AwaitingGas');
    expect(load().error).toMatch(/needs Base Sepolia ETH/);
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('wrong recipient in the attested message: Failed, never minted', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    await advance(insert({ recipient: '0x' + '11'.repeat(20) }));
    expect(load().state).toBe('Failed');
    expect(load().error).toMatch(/mintRecipient/);
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('wrong amount in the attested message: Failed, never minted', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    await advance(insert({ burned: '60000000' }));
    expect(load().state).toBe('Failed');
    expect(load().error).toMatch(/amount/);
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('wrong destination domain: Failed, never minted', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    await advance(insert({ dest_domain: 0 }));
    expect(load().state).toBe('Failed');
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('Iris rate limit: keeps state and backs off', async () => {
    iris.fetchIrisMessages.mockRejectedValue(new Error('Iris rate limited (429): back off for 5 minutes'));
    await advance(insert());
    expect(load().state).toBe('Burned');
    expect(Number(kv.get('relayer_backoff_until'))).toBeGreaterThan(Date.now() / 1000);
    expect(await relayOnce()).toBe(0); // backing off
  });

  it('network error while submitting: state unchanged, retried later (nonce re-checked first)', async () => {
    evm.receiveOnBase.mockRejectedValueOnce(new Error('fetch failed'));
    await advance(insert({ state: 'Attested', nonce: NONCE, message: fixture.message, attestation: '0x01' }));
    expect(load()).toMatchObject({ state: 'Attested', dest_tx: null });
    await advance(load());
    expect(evm.isNonceUsed).toHaveBeenCalledTimes(2);
    expect(load()).toMatchObject({ state: 'Minting', dest_tx: MINT_TX });
  });

  it('reverted destination tx with unused nonce: Failed (not blindly retried)', async () => {
    evm.getTransactionReceipt.mockResolvedValue({ status: 'reverted' });
    evm.verifyBaseMint.mockResolvedValue({ ok: false, status: 'reverted', blockNumber: 1n });
    await advance(insert({ state: 'Minting', nonce: NONCE, message: fixture.message, attestation: '0x01', dest_tx: MINT_TX }));
    expect(load().state).toBe('Failed');
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('reverted tx because another relayer won the race: follows the winning tx', async () => {
    const WINNER = '0x' + 'cd'.repeat(32);
    evm.getTransactionReceipt.mockResolvedValue({ status: 'reverted' });
    evm.verifyBaseMint.mockResolvedValueOnce({ ok: false, status: 'reverted', blockNumber: 1n });
    evm.isNonceUsed.mockResolvedValue(true);
    evm.findMintTxByNonce.mockResolvedValue(WINNER);
    await advance(insert({ state: 'Minting', nonce: NONCE, message: fixture.message, attestation: '0x01', dest_tx: MINT_TX }));
    expect(load()).toMatchObject({ state: 'Minting', dest_tx: WINNER });
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(load());
    expect(load()).toMatchObject({ state: 'Completed', dest_tx: WINNER });
    expect(evm.receiveOnBase).not.toHaveBeenCalled();
  });

  it('records the full lifecycle history', async () => {
    iris.fetchIrisMessages.mockResolvedValue([attested]);
    evm.getTransactionReceipt.mockResolvedValue({ status: 'success' });
    await advance(insert());
    const states = (JSON.parse(load().history) as { state: string }[]).map((h) => h.state);
    expect(states).toEqual(['Attested', 'Minting', 'Completed']);
  });
});
