/**
 * CCTP v2 message parsing. Header (148 bytes): version u32, sourceDomain u32, destinationDomain u32,
 * nonce bytes32, sender bytes32, recipient bytes32, destinationCaller bytes32,
 * minFinalityThreshold u32, finalityThresholdExecuted u32.
 * BurnMessageV2 body: version u32, burnToken bytes32, mintRecipient bytes32, amount u256,
 * messageSender bytes32, maxFee u256, feeExecuted u256, expirationBlock u256, hookData bytes.
 * Needed because Iris returns null decoded addresses for Stellar-sourced messages.
 */
export type ParsedCctpMessage = {
  sourceDomain: number;
  destinationDomain: number;
  nonce: string;
  destinationCaller: string;
  minFinalityThreshold: number;
  burnToken: string;
  mintRecipient: string;
  amount: bigint; // 6-decimal canonical
  messageSender: string;
  maxFee: bigint;
  feeExecuted: bigint; // 0 in the original burn message; set by Circle in the attested message
  hookData: string;
};

const hex = (b: Buffer) => `0x${b.toString('hex')}`;

export function parseCctpMessage(messageHex: string): ParsedCctpMessage {
  const m = Buffer.from(messageHex.replace(/^0x/, ''), 'hex');
  if (m.length < 148 + 228) throw new Error(`CCTP message too short: ${m.length} bytes`);
  const b = m.subarray(148);
  return {
    sourceDomain: m.readUInt32BE(4),
    destinationDomain: m.readUInt32BE(8),
    nonce: hex(m.subarray(12, 44)),
    destinationCaller: hex(m.subarray(108, 140)),
    minFinalityThreshold: m.readUInt32BE(140),
    burnToken: hex(b.subarray(4, 36)),
    mintRecipient: hex(b.subarray(36, 68)),
    amount: BigInt(hex(b.subarray(68, 100))),
    messageSender: hex(b.subarray(100, 132)),
    maxFee: BigInt(hex(b.subarray(132, 164))),
    feeExecuted: BigInt(hex(b.subarray(164, 196))),
    hookData: hex(b.subarray(228)),
  };
}
