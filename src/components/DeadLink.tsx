'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
export function DeadLink() {
  const { t } = useT();
  return <div className="mx-auto max-w-xl grow px-5 py-24"><h1 className="text-3xl">{t('linkDead')}</h1><p className="mt-3 text-lg text-soft">{t('linkDeadText')}</p><Link href="/" className="btn btn-main mt-8">Niwahana</Link></div>;
}
