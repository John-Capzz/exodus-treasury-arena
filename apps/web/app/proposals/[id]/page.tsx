import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SkeletonRows } from '@/components/ui';
import { ProposalDetail } from './view';

export const metadata: Metadata = { title: 'Proposal' };

export default function Page({ params }: PageProps<'/proposals/[id]'>) {
  return (
    <Suspense fallback={<SkeletonRows rows={6} />}>
      <ProposalDetail params={params} />
    </Suspense>
  );
}
