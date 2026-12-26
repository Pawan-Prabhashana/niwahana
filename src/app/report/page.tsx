import type { Metadata } from 'next';
import { Report } from '@/components/Report';
export const metadata: Metadata = { title: 'Print a plan' };
export default function Page() {
  return <Report />;
}
