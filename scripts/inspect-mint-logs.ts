// Read-only: prints MessageTransmitterV2 logs of a Base Sepolia mint tx and checks the MessageReceived signature.
import { keccak256, toHex } from 'viem';
import { basePublic } from '@exodus-arena/core/cctp/evm';
import { BASE_SEPOLIA } from '@exodus-arena/core/config';
const hash = (process.argv[2] ?? '0x38fd6a073c058af4a7c0a1383c39fd3cf6f0bd81fbbc6c026b99c3cae2e53108') as `0x${string}`;
const rc = await basePublic().getTransactionReceipt({ hash });
const sig = keccak256(toHex('MessageReceived(address,uint32,bytes32,bytes32,uint32,bytes)'));
console.log('expected topic0', sig);
for (const l of rc.logs.filter((x) => x.address.toLowerCase() === BASE_SEPOLIA.messageTransmitterV2.toLowerCase())) console.log(l.topics);
