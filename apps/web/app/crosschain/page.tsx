import type { Metadata } from 'next';
import { CrosschainView } from './view';

export const metadata: Metadata = { title: 'Cross-chain' };

export default function Page() {
  return <CrosschainView />;
}
