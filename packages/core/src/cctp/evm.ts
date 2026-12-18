import { createPublicClient, createWalletClient, http, parseAbi, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { BASE_SEPOLIA } from '../config.ts';
import { evmRelayerKey } from '../keys.ts';

export const messageTransmitterAbi = parseAbi([
  'function receiveMessage(bytes message, bytes attestation) returns (bool)',
  'function usedNonces(bytes32 nonce) view returns (uint256)',
]);
export const erc20Abi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]);

export const basePublic = () => createPublicClient({ chain: baseSepolia, transport: http(BASE_SEPOLIA.rpcUrl) });

export function relayerAccount() {
  return privateKeyToAccount(evmRelayerKey());
}

/** True if this CCTP v2 nonce was already received on Base Sepolia (prevents duplicate mint attempts). */
export async function isNonceUsed(nonce: Hex): Promise<boolean> {
  const used = await basePublic().readContract({
    address: BASE_SEPOLIA.messageTransmitterV2 as Hex, abi: messageTransmitterAbi, functionName: 'usedNonces', args: [nonce],
  });
  return used !== 0n;
}

/** Submit receiveMessage. Simulates first so a revert never costs gas. */
export async function receiveOnBase(message: Hex, attestation: Hex): Promise<Hex> {
  const account = relayerAccount();
  const pub = basePublic();
  const { request } = await pub.simulateContract({
    account, address: BASE_SEPOLIA.messageTransmitterV2 as Hex, abi: messageTransmitterAbi,
    functionName: 'receiveMessage', args: [message, attestation],
  });
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(BASE_SEPOLIA.rpcUrl) });
  return wallet.writeContract(request);
}

/** Independent verification: receipt succeeded AND a USDC Transfer (mint) to `recipient` of `amount6` is in its logs. */
export async function verifyBaseMint(txHash: Hex, recipient: Hex, amount6: bigint) {
  const pub = basePublic();
  const receipt = await pub.getTransactionReceipt({ hash: txHash });
  const usdc = BASE_SEPOLIA.usdc.toLowerCase();
  const transferTopic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const minted = receipt.logs.find((l) =>
    l.address.toLowerCase() === usdc && l.topics[0] === transferTopic &&
    l.topics[2] && BigInt(l.topics[2]) === BigInt(recipient) && BigInt(l.data) === amount6);
  return { ok: receipt.status === 'success' && !!minted, status: receipt.status, blockNumber: receipt.blockNumber, logIndex: minted?.logIndex };
}
