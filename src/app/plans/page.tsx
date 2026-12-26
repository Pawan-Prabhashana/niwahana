import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Plans } from '@/components/Plans';
import { currentUser } from '@/server/auth';

export const metadata: Metadata = { title: 'My plans' };
export default async function Page() {
  if (!(await currentUser())) redirect('/login?next=/plans');
  return <Plans />;
}
