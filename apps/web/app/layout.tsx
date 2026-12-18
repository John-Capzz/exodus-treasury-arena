import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { AppShell } from '@/components/shell';

const ui = Inter({ variable: '--font-ui', subsets: ['latin'] });
const heading = Bricolage_Grotesque({ variable: '--font-heading', subsets: ['latin'], weight: ['500', '600', '700', '800'] });
const code = JetBrains_Mono({ variable: '--font-code', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'ORBIT — Agents propose. You approve. Money moves.', template: '%s · ORBIT' },
  description:
    'ORBIT is a treasury strategy arena on Stellar testnet: forecasts become signals, strategy agents propose, an on-chain Guardian enforces the owner’s policy, and USDC moves cross-chain via Circle CCTP.',
};

export const viewport: Viewport = {
  themeColor: '#fbf8f1',
  colorScheme: 'light',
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
