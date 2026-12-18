'use client';

import Link from 'next/link';
import { useWallet } from '@/lib/wallet';
import { shortAddr } from '@/lib/format';
import { Button, buttonClass } from './ui';

export function ConnectCta() {
  const w = useWallet();
  if (w.address)
    return (
      <Link href="/settings" className={buttonClass('ghost')}>
        Connected · <span className="num">{shortAddr(w.address)}</span>
      </Link>
    );
  return (
    <Button variant="ghost" onClick={() => void w.connect()} disabled={w.connecting}>
      {w.connecting ? 'Connecting…' : 'Connect wallet'}
    </Button>
  );
}
