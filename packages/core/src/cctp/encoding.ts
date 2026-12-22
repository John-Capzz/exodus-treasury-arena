import { StrKey } from '@stellar/stellar-sdk';
import { getAddress, isAddress } from 'viem';

/** EVM address -> left-zero-padded 32 bytes (CCTP mintRecipient / destinationCaller). */
export function evmAddressToBytes32(addr: string): Buffer {
  if (!isAddress(addr, { strict: false })) throw new Error(`invalid EVM address: ${addr}`);
  const out = Buffer.alloc(32);
  Buffer.from(getAddress(addr).slice(2), 'hex').copy(out, 12);
  return out;
}

export function bytes32ToEvmAddress(b: Buffer | Uint8Array): `0x${string}` {
  const buf = Buffer.from(b);
  if (buf.length !== 32) throw new Error('expected 32 bytes');
  if (!buf.subarray(0, 12).equals(Buffer.alloc(12))) throw new Error('not a left-padded EVM address');
  return getAddress(`0x${buf.subarray(12).toString('hex')}`);
}

/** Stellar contract (C...) -> raw 32-byte id. CCTP assumes Stellar mint recipients are contracts. */
export function contractToBytes32(strkey: string): Buffer {
  if (!StrKey.isValidContract(strkey)) throw new Error(`not a contract strkey: ${strkey}`);
  return Buffer.from(StrKey.decodeContract(strkey));
}

/** Stellar account (G...) -> raw 32-byte ed25519 key (used for EXODUS's local recipient encoding). */
export function accountToBytes32(strkey: string): Buffer {
  if (!StrKey.isValidEd25519PublicKey(strkey)) throw new Error(`not an account strkey: ${strkey}`);
  return Buffer.from(StrKey.decodeEd25519PublicKey(strkey));
}

/**
 * CctpForwarder hookData for EVM -> Stellar transfers (Circle docs, checked 2026-12-18):
 * bytes 0-23 zero, 24-27 version=0 (BE u32), 28-31 len(forwardRecipient) (BE u32),
 * then the recipient strkey as UTF-8. mintRecipient AND destinationCaller must both be the forwarder.
 */
export function buildForwarderHookData(forwardRecipient: string): Buffer {
  const ok =
    StrKey.isValidEd25519PublicKey(forwardRecipient) ||
    StrKey.isValidContract(forwardRecipient) ||
    StrKey.isValidMed25519PublicKey(forwardRecipient);
  if (!ok) throw new Error(`invalid forward recipient: ${forwardRecipient}`);
  const r = Buffer.from(forwardRecipient, 'utf8');
  const head = Buffer.alloc(32);
  head.writeUInt32BE(0, 24);
  head.writeUInt32BE(r.length, 28);
  return Buffer.concat([head, r]);
}
