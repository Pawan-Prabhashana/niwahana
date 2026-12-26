import type { Metadata } from 'next';
import { How } from '@/components/How';
import { hasAi } from '@/server/env';
export const metadata: Metadata = { title: 'How it works' };
export default function Page() {
  return <How ai={hasAi()} />;
}
