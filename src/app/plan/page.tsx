import type { Metadata } from 'next';
import { Studio } from '@/components/studio/Studio';
import { currentUser } from '@/server/auth';
import { hasAccounts } from '@/server/env';

export const metadata: Metadata = { title: 'Plan a house' };
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const { start } = await searchParams;
  const user = await currentUser();
  return <Studio account={!hasAccounts() ? 'off' : user ? 'in' : 'out'} begin={start === 'photo' || start === 'sample' || start === 'new' ? start : undefined} />;
}
