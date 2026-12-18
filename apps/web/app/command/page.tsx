import type { Metadata } from 'next';
import { CommandView } from './view';

export const metadata: Metadata = { title: 'Command Centre' };

export default function Page() {
  return <CommandView />;
}
