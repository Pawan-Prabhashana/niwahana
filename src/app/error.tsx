'use client';
import { useT } from '@/lib/i18n';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useT();
  return <div role="alert" className="mx-auto max-w-xl grow px-5 py-24"><p className="text-lg">{t('failed')}</p><button type="button" className="btn btn-main mt-6" onClick={reset}>{t('retry')}</button></div>;
}
