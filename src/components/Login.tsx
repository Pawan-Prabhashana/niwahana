'use client';
import { useState } from 'react';
import { useT } from '@/lib/i18n';

export function Login({ google, next, accounts, failed }: { google: boolean; next: string; accounts: boolean; failed: boolean }) {
  const { t } = useT();
  const [make, setMake] = useState(false);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [state, setState] = useState<'idle' | 'busy' | 'accWrong' | 'accTaken' | 'accFail' | 'accGoogle'>(failed ? 'accGoogle' : 'idle');
  if (!accounts) return <p className="mx-auto max-w-xl grow px-5 py-24 text-lg">{t('noAccounts')}</p>;
  const post = (path: string, data: object) => fetch(`/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  const go = async () => {
    setState('busy');
    try {
      const r = await post(make ? 'sign-up/email' : 'sign-in/email', make ? f : { email: f.email, password: f.password });
      if (r.ok) return location.assign(next);
      setState(r.status >= 500 || r.status === 429 ? 'accFail' : make ? 'accTaken' : 'accWrong');
    } catch {
      setState('accFail');
    }
  };
  const withGoogle = async () => {
    try {
      const { url } = (await (await post('sign-in/social', { provider: 'google', callbackURL: next, errorCallbackURL: `/login?next=${encodeURIComponent(next)}` })).json()) as { url?: string };
      if (url) return location.assign(url);
      setState('accFail');
    } catch {
      setState('accFail');
    }
  };
  return (
    <div className="mx-auto w-full max-w-md px-5 py-14">
      <h1 className="text-3xl">{t(make ? 'accNew' : 'accTitle')}</h1>
      <p className="mt-2 text-soft">{t('accText')}</p>
      {google && <button type="button" className="btn btn-line mt-6 w-full" onClick={() => void withGoogle()}>{t('google')}</button>}
      <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {make && <div><label className="label" htmlFor="n">{t('yourName')}</label><input id="n" className="field" autoComplete="name" required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>}
        <div><label className="label" htmlFor="e">{t('email')}</label><input id="e" type="email" className="field" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className="label" htmlFor="p">{t('password')}</label><input id="p" type="password" className="field" autoComplete={make ? 'new-password' : 'current-password'} required minLength={make ? 10 : 1} maxLength={128} value={f.password} aria-describedby={make ? 'ph' : undefined} onChange={(e) => setF({ ...f, password: e.target.value })} />{make && <p id="ph" className="hint mt-1">{t('passwordHint')}</p>}</div>
        {state !== 'idle' && state !== 'busy' && <p role="alert" className="rounded-r-lg border-l-4 border-clay bg-card p-3">{t(state)}</p>}
        <button type="submit" className="btn btn-main w-full" disabled={state === 'busy'}>{t(make ? 'accCreate' : 'signIn')}</button>
      </form>
      <button type="button" className="btn btn-quiet mt-4" onClick={() => { setMake(!make); setState('idle'); }}>{t(make ? 'accHave' : 'accNeed')}</button>
    </div>
  );
}
