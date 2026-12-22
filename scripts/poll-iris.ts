import { waitForAttestation } from '@exodus-arena/core/cctp/iris';
const [domain, hash] = process.argv.slice(2);
if (!domain || !hash) throw new Error('usage: poll-iris <sourceDomain> <txHash>');
const m = await waitForAttestation(Number(domain), hash, { timeoutMs: 20 * 60_000, onPoll: (s) => console.log(new Date().toISOString(), s) });
console.log(JSON.stringify({ status: m.status, eventNonce: m.eventNonce, cctpVersion: m.cctpVersion, attestation: m.attestation.slice(0, 20) + '…', messageLen: m.message.length }, null, 2));
