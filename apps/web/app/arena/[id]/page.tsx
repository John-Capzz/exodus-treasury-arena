import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SkeletonRows } from '@/components/ui';
import { MarketDetail } from './view';

export const metadata: Metadata = { title: 'Market' };

export default function Page({ params }: PageProps<'/arena/[id]'>) {
  return (
    <Suspense fallback={<SkeletonRows rows={6} />}>
      <MarketDetail params={params} />
    </Suspense>
  );
}
