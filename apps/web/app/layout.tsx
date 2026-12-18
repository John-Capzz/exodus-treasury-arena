import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Sora } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { AppShell } from '@/components/shell';

const ui = Inter({ variable: '--font-ui', subsets: ['latin'] });
const heading = Sora({ variable: '--font-heading', subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const code = JetBrains_Mono({ variable: '--font-code', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'ORBIT — Predict the move. Govern the money.', template: '%s · ORBIT' },
  description:
    'A gamified cross-chain treasury command centre on Stellar testnet: forecasts become signals, agents propose, an on-chain Guardian enforces the owner’s policy, and USDC moves via Circle CCTP.',
};

export const viewport: Viewport = {
  themeColor: '#0b0e14',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${ui.variable} ${heading.variable} ${code.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
