'use client';

import type { ReactNode } from 'react';
import { ConfigProvider } from '@/lib/config';
import { WalletProvider } from '@/lib/wallet';
import { TxProvider } from '@/lib/tx';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider>
      <WalletProvider>
        <TxProvider>{children}</TxProvider>
      </WalletProvider>
    </ConfigProvider>
  );
}
