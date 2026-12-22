// Independent verification of completed CCTP mints on Base Sepolia (read-only).
import type { Hex } from 'viem';
import { basePublic, erc20Abi, isNonceUsed, verifyBaseMint } from '@exodus-arena/core/cctp/evm';
import { BASE_SEPOLIA } from '@exodus-arena/core/config';
import { getDb } from '@exodus-arena/core/db';

const rows = getDb().prepare(`SELECT id, nonce, dest_tx, recipient, burned FROM transfers WHERE state = 'Completed'`).all() as { id: string; nonce: string; dest_tx: string; recipient: string; burned: string }[];
const pub = basePublic();
for (const r of rows) {
  const rc = await pub.getTransactionReceipt({ hash: r.dest_tx as Hex });
  const v = await verifyBaseMint(r.dest_tx as Hex, r.recipient as Hex, BigInt(r.burned) / 10n);
  console.log({ burn: r.id, mint: r.dest_tx, block: rc.blockNumber.toString(), status: rc.status, from: rc.from, to: rc.to, mintLogFound: v.ok, nonceUsed: await isNonceUsed(r.nonce as Hex), url: BASE_SEPOLIA.explorerTx(r.dest_tx) });
}
const bal = await pub.readContract({ address: BASE_SEPOLIA.usdc as Hex, abi: erc20Abi, functionName: 'balanceOf', args: ['0x04D9e253D821DF2329aF690790c108eF003b58DF'] });
console.log('recipient USDC balance on Base Sepolia (6 dec):', bal.toString());
console.log('relayer ETH left (wei):', (await pub.getBalance({ address: '0x04D9e253D821DF2329aF690790c108eF003b58DF' })).toString(), 'nonce:', await pub.getTransactionCount({ address: '0x04D9e253D821DF2329aF690790c108eF003b58DF' }));
