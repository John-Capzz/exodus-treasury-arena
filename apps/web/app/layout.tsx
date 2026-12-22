import type { Metadata, Viewport } from 'next';
import { Bodoni_Moda, Jost, JetBrains_Mono, Pinyon_Script } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { AppShell } from '@/components/shell';

// Type system, taken from the brand reference: a high-contrast Didone for display, a fine copperplate
// script used sparingly as an accent, and a quiet geometric sans for everything that must be read.
const ui = Jost({ variable: '--font-ui', subsets: ['latin'] });
const heading = Bodoni_Moda({ variable: '--font-heading', subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'] });
const script = Pinyon_Script({ variable: '--font-script', subsets: ['latin'], weight: '400' });
const code = JetBrains_Mono({ variable: '--font-code', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'EXODUS — Agents propose. You approve. Money moves.', template: '%s · EXODUS' },
  description:
    'EXODUS is a treasury strategy arena on Stellar testnet: forecasts become signals, strategy agents propose, an on-chain Guardian enforces the owner’s policy, and USDC moves cross-chain via Circle CCTP.',
};

export const viewport: Viewport = {
  themeColor: '#f4f1e8',
  colorScheme: 'light',
};

// One-time rename migration: browser state saved under the project's former name ("orbit.*") is
// copied to "exodus.*" before the app reads it, so returning testers keep their wallet, treasuries
// and browser agent keys. Copies only; never overwrites an existing value.
const MIGRATE = `try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('orbit.')===0){var n='exodus.'+k.slice(6);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(k));}}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${ui.variable} ${heading.variable} ${script.variable} ${code.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MIGRATE }} />
      </head>
      <body className="min-h-full">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
