import { describe, expect, it } from 'vitest';
import { StrKey } from '@stellar/stellar-sdk';
import fixture from './fixtures/proof-b-burn.json' with { type: 'json' };
import { parseCctpMessage } from '../src/cctp/message.ts';
import { buildForwarderHookData, bytes32ToEvmAddress, contractToBytes32, evmAddressToBytes32 } from '../src/cctp/encoding.ts';
import { cctpBurnable, formatUsdc, parseUsdc } from '../src/amounts.ts';
import { CCTP } from '../src/config.ts';

describe('CCTP v2 message parsing (real testnet burn)', () => {
  const p = parseCctpMessage(fixture.message);
  it('decodes header', () => {
    expect(p.sourceDomain).toBe(27);
    expect(p.destinationDomain).toBe(6);
    expect(p.minFinalityThreshold).toBe(2000);
    expect(p.destinationCaller).toBe('0x' + '00'.repeat(32));
  });
  it('decodes burn body', () => {
    expect(bytes32ToEvmAddress(Buffer.from(p.mintRecipient.slice(2), 'hex'))).toBe('0x04D9e253D821DF2329aF690790c108eF003b58DF');
    expect(p.amount).toBe(1_000_000n); // 1 USDC in 6 decimals
    expect(p.maxFee).toBe(0n);
    // message sender is the probe contract itself (proof that a contract was the CCTP caller)
    const sender = StrKey.encodeContract(Buffer.from(p.messageSender.slice(2), 'hex'));
    expect(sender).toBe('CATVL3EXQ4GD2GNI3AHUGF5X6WJCI7TZZLB6LN7W3JSRVIOXUZUAAO4M');
  });
});

describe('address encoding', () => {
  it('pads EVM addresses to 32 bytes and back', () => {
    const b = evmAddressToBytes32('0x04d9e253d821df2329af690790c108ef003b58df');
    expect(b.length).toBe(32);
    expect(b.subarray(0, 12).equals(Buffer.alloc(12))).toBe(true);
    expect(bytes32ToEvmAddress(b)).toBe('0x04D9e253D821DF2329aF690790c108eF003b58DF');
  });
  it('rejects invalid EVM addresses', () => {
    expect(() => evmAddressToBytes32('0x1234')).toThrow();
  });
  it('encodes contract strkeys only', () => {
    expect(contractToBytes32(CCTP.cctpForwarder).length).toBe(32);
    expect(() => contractToBytes32('GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5')).toThrow();
  });
  it('builds CctpForwarder hookData per Circle layout', () => {
    const g = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
    const h = buildForwarderHookData(g);
    expect(h.subarray(0, 24).equals(Buffer.alloc(24))).toBe(true);
    expect(h.readUInt32BE(24)).toBe(0);
    expect(h.readUInt32BE(28)).toBe(0x38);
    expect(h.subarray(32).toString('utf8')).toBe(g);
    expect(() => buildForwarderHookData('not-an-address')).toThrow();
  });
});

describe('amounts (7 vs 6 decimals)', () => {
  it('truncates 7th-decimal dust like the CCTP contract', () => {
    expect(cctpBurnable(parseUsdc('0.1234567'))).toEqual({ burned: 1_234_560n, dust: 7n, canonical: 123_456n });
  });
  it('parses and formats without floats', () => {
    expect(parseUsdc('40')).toBe(400_000_000n);
    expect(formatUsdc(400_000_000n)).toBe('40');
    expect(formatUsdc(1_234_567n)).toBe('0.1234567');
    expect(() => parseUsdc('1.12345678')).toThrow();
  });
});
