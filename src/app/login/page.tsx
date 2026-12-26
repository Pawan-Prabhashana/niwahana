import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Login } from '@/components/Login';
import { currentUser } from '@/server/auth';
import { hasAccounts, hasGoogle } from '@/server/env';

export const metadata: Metadata = { title: 'Sign in' };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  // Only paths on this website are allowed, never another address.
  const to = next && /^\/(?![/\\])[\w/?=-]*$/.test(next) ? next : '/plans';
  if (await currentUser()) redirect(to);
  return <Login google={hasGoogle()} next={to} accounts={hasAccounts()} failed={!!error} />;
}
