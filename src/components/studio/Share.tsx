'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check, Copy, Printer } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Dialog } from '../ui';

const send = async (url: string, method: string, data?: object) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  if (!r.ok) throw Object.assign(new Error('request'), { status: r.status });
  return r.json();
};

/** Saves the open plan and returns its id. */
export async function savePlan(): Promise<string> {
  const { project, savedId, saved } = useStore.getState();
  if (!project) throw new Error('nothing to save');
  if (savedId) {
    try {
      await send(`/api/plans/${savedId}`, 'PUT', { project });
      if (useStore.getState().project === project) saved(savedId);
      return savedId;
    } catch (e) {
      // The saved copy may have been deleted, or belong to another account on this device.
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
  const { id } = (await send('/api/plans', 'POST', { project })) as { id: string };
  if (useStore.getState().project === project) saved(id);
  return id;
}

export function ShareDialog({ open, onClose, account }: { open: boolean; onClose: () => void; account: 'off' | 'out' | 'in' }) {
  const { t } = useT();
  const [money, setMoney] = useState(false);
  const [link, setLink] = useState<{ url: string; id: string } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'bad' | 'off' | 'copied'>('idle');
  const make = async (showMoney: boolean) => {
    setState('busy');
    try {
      const id = await savePlan();
      const { token } = (await send(`/api/plans/${id}/share`, 'POST', { money: showMoney })) as { token: string };
      setLink({ id, url: `${location.origin}/s/${token}` });
      setState('idle');
    } catch {
      setState('bad');
    }
  };
  return (
    <Dialog open={open} onClose={() => { onClose(); setState('idle'); }} title={t('shareTitle')}>
      {account === 'off' && <p>{t('noAccounts')}</p>}
      {account === 'out' && <><p>{t('shareNeed')}</p><Link href="/login?next=/plan" className="btn btn-main mt-4">{t('signIn')}</Link></>}
      {account === 'in' && (
        <>
          <p>{t('shareText')}</p>
          <label className="mt-4 flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-blue" checked={money} onChange={(e) => { setMoney(e.target.checked); if (link) void make(e.target.checked); }} /> {t('shareMoney')}</label>
          {!link ? <button type="button" className="btn btn-main mt-5" disabled={state === 'busy'} onClick={() => void make(money)}>{t(state === 'busy' ? 'saving' : 'shareMake')}</button> : (
            <div className="mt-5">
              <div className="flex gap-2">
                <input readOnly aria-label={t('share')} className="field" value={link.url} onFocus={(e) => e.target.select()} />
                <button type="button" className="btn btn-main shrink-0" onClick={async () => { await navigator.clipboard.writeText(link.url).then(() => setState('copied'), () => {}); }}>{state === 'copied' ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />} {t(state === 'copied' ? 'shareCopied' : 'shareCopy')}</button>
              </div>
              <button type="button" className="btn btn-quiet mt-3 !text-clay" onClick={async () => { try { await send(`/api/plans/${link.id}/share`, 'DELETE'); setLink(null); setState('off'); } catch { setState('bad'); } }}>{t('shareOff')}</button>
            </div>
          )}
        </>
      )}
      <p role="status" className="mt-3 empty:hidden">{state === 'bad' ? t('saveFail') : state === 'off' ? t('shareOffDone') : ''}</p>
      <Link href="/report" className="btn btn-line mt-6"><Printer size={18} aria-hidden /> {t('printPdf')}</Link>
    </Dialog>
  );
}
