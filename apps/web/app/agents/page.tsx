import type { Metadata } from 'next';
import { AgentsView } from './view';

export const metadata: Metadata = { title: 'Agent Centre' };

export default function Page() {
  return <AgentsView />;
}
