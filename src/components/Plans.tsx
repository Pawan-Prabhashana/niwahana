'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Project } from '@/lib/house/types';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Comment } from '@/server/plans';
import { CommentList } from './Shared';

interface Row { id: string; title: string; shared: boolean; updated_at: string }

export function Plans() {
  const { t, lang } = useT();
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [bad, setBad] = useState(false);
  const [talk, setTalk] = useState<{ id: string; list: Comment[] } | null>(null);
  const load = () => fetch('/api/plans').then((r) => (r.ok ? r.json() : Promise.reject())).then((d: { plans: Row[] }) => { setRows(d.plans); setBad(false); }, () => setBad(true));
  useEffect(() => { void load(); }, []);
  const get = async (id: string) => {
    const r = await fetch(`/api/plans/${id}`);
    if (!r.ok) throw new Error();
    return (await r.json()) as { project: Project; comments: Comment[] };
  };
  const act = (f: () => Promise<unknown>) => f().catch(() => setBad(true));
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl">{t('plansTitle')}</h1><Link href="/plan?start=new" className="btn btn-main">{t('newPlan')}</Link></div>
      {bad && <p role="alert" className="mt-6 rounded-r-lg border-l-4 border-clay bg-card p-3">{t('accFail')}</p>}
      {!rows && !bad && <p className="mt-8 text-soft">{t('loading')}</p>}
      {rows && !rows.length && <p className="mt-8 text-lg text-soft">{t('plansNone')}</p>}
      <ul className="rows mt-8 border-y border-line empty:hidden">
        {rows?.map((r) => {
          const name = r.title || t('unnamed');
          return (
            <li key={r.id} className="py-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="mr-auto"><h2 className="text-xl">{name}</h2><p className="text-[0.9375rem] text-soft">{t('plansUpdated', { date: new Date(r.updated_at).toLocaleDateString(lang === 'en' ? 'en-GB' : `${lang}-LK`) })}{r.shared && `, ${t('sharedBy')}`}</p></div>
                {r.shared && <button type="button" className="btn btn-quiet" aria-expanded={talk?.id === r.id} onClick={() => (talk?.id === r.id ? setTalk(null) : void act(async () => setTalk({ id: r.id, list: (await get(r.id)).comments })))}>{t('comments')}</button>}
                <button type="button" className="btn btn-line" onClick={() => void act(async () => { useStore.getState().open((await get(r.id)).project, r.id); router.push('/plan'); })}>{t('plansOpen')}</button>
                <button type="button" className="btn btn-quiet !text-clay" onClick={() => { if (confirm(t('plansDeleteAsk', { name }))) void act(async () => { const x = await fetch(`/api/plans/${r.id}`, { method: 'DELETE' }); if (!x.ok) throw new Error(); await load(); }); }}>{t('plansDelete')}</button>
              </div>
              {talk?.id === r.id && <div className="mt-4"><CommentList list={talk.list} /></div>}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-quiet mt-14 !text-clay" onClick={() => { if (confirm(t('delAccountAsk'))) void act(async () => { const r = await fetch('/api/auth/delete-user', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); if (!r.ok) throw new Error(); location.assign('/'); }); }}>{t('delAccount')}</button>
    </div>
  );
}
