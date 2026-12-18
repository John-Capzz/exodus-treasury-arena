import type { Metadata } from 'next';
import { ProposalsView } from './view';

export const metadata: Metadata = { title: 'Proposals' };

export default function Page() {
  return <ProposalsView />;
}
