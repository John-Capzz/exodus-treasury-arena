// Read-only preflight for pending CCTP transfers: attestation, decoded message, nonce status, simulated receiveMessage.
import type { Hex } from 'viem';
import { basePublic, isNonceUsed, messageTransmitterAbi, relayerAccount } from '@exodus-arena/core/cctp/evm';
import { fetchIrisMessages } from '@exodus-arena/core/cctp/iris';
import { parseCctpMessage } from '@exodus-arena/core/cctp/message';
import { BASE_SEPOLIA } from '@exodus-arena/core/config';
import { getDb } from '@exodus-arena/core/db';

const rows = getDb().prepare(`SELECT id, treasury, proposal_id, amount, burned, recipient, state FROM transfers WHERE state NOT IN ('Completed','Failed')`).all() as { id: string; treasury: string; proposal_id: number; amount: string; burned: string; recipient: string; state: string }[];
const account = relayerAccount();
for (const r of rows) {
  console.log(`\n== transfer ${r.id} (treasury ${r.treasury.slice(0, 6)}…, proposal ${r.proposal_id}, state ${r.state})`);
  const m = (await fetchIrisMessages(27, r.id))?.[0];
  if (!m) { console.log('iris: not found'); continue; }
  console.log('iris status:', m.status, 'nonce:', m.eventNonce);
  const p = parseCctpMessage(m.message);
  const recipient = `0x${p.mintRecipient.slice(-40)}`;
  console.log('decoded:', { src: p.sourceDomain, dst: p.destinationDomain, recipient, amount6: p.amount.toString(), expected6: (BigInt(r.burned) / 10n).toString(), destinationCaller: p.destinationCaller, maxFee: p.maxFee.toString() });
  console.log('checks:', { domainOk: p.destinationDomain === 6, recipientOk: recipient.toLowerCase() === r.recipient.toLowerCase(), amountOk: p.amount === BigInt(r.burned) / 10n });
  const used = await isNonceUsed(m.eventNonce as Hex);
  console.log('nonce already used on Base:', used);
  if (!used) {
    try {
      const sim = await basePublic().simulateContract({ account, address: BASE_SEPOLIA.messageTransmitterV2 as Hex, abi: messageTransmitterAbi, functionName: 'receiveMessage', args: [m.message as Hex, m.attestation as Hex] });
      console.log('simulate receiveMessage: OK, returns', sim.result);
    } catch (e) { console.log('simulate receiveMessage FAILED:', (e as Error).message.split('\n').slice(0, 3).join(' | ')); }
  }
}
