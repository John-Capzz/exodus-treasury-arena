import type { Metadata } from 'next';
import { TreasuryPageView } from './view';

export const metadata: Metadata = { title: 'Treasury' };

export default function Page() {
  return <TreasuryPageView />;
}
