// Completes a Stellar -> Base Sepolia CCTP transfer: fetch attestation, receiveMessage, verify mint.
import { waitForAttestation } from '@exodus-arena/core/cctp/iris';
import { basePublic, isNonceUsed, receiveOnBase, relayerAccount, verifyBaseMint } from '@exodus-arena/core/cctp/evm';
import { BASE_SEPOLIA } from '@exodus-arena/core/config';
import type { Hex } from 'viem';
import { parseCctpMessage } from '@exodus-arena/core/cctp/message';

const stellarTx = process.argv[2];
if (!stellarTx) throw new Error('usage: cctp-mint-base <stellarBurnTxHash>');
const relayer = relayerAccount().address;
const bal = await basePublic().getBalance({ address: relayer });
console.log('relayer', relayer, 'Base Sepolia ETH (wei):', bal.toString());
const m = await waitForAttestation(27, stellarTx, { onPoll: (s) => console.log('iris:', s) });
const nonce = m.eventNonce as Hex;
if (await isNonceUsed(nonce)) { console.log('nonce already used on Base: transfer was already minted'); process.exit(0); }
if (bal === 0n) throw new Error(`relayer has no Base Sepolia ETH; fund ${relayer}`);
const hash = await receiveOnBase(m.message as Hex, m.attestation as Hex);
console.log('receiveMessage tx:', hash, BASE_SEPOLIA.explorerTx(hash));
await basePublic().waitForTransactionReceipt({ hash });
const parsed = parseCctpMessage(m.message);
const recipient = `0x${parsed.mintRecipient.slice(-40)}` as Hex;
console.log('verify:', await verifyBaseMint(hash, recipient, parsed.amount));
