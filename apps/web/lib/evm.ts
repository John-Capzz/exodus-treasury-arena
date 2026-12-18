/** Optional injected EVM wallet (Base Sepolia): read the connected address only. No signing. */
import { createWalletClient, custom, type EIP1193Provider } from 'viem';
import { baseSepolia } from 'viem/chains';

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export const BASE_SEPOLIA_CHAIN_ID = baseSepolia.id; // 84532

export function hasInjectedEvm(): boolean {
  return typeof window !== 'undefined' && !!window.ethereum;
}

export async function connectEvm(): Promise<{ address: string; chainId: number }> {
  if (!hasInjectedEvm()) throw new Error('No injected EVM wallet found (e.g. MetaMask).');
  const client = createWalletClient({ chain: baseSepolia, transport: custom(window.ethereum!) });
  const addrs = await client.requestAddresses();
  if (!addrs[0]) throw new Error('The EVM wallet returned no address.');
  const chainId = await client.getChainId();
  return { address: addrs[0], chainId };
}
