import type { Metadata } from 'next';
import { ArenaView } from './view';

export const metadata: Metadata = { title: 'Arena' };

export default function Page() {
  return <ArenaView />;
}
