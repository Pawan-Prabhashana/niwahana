'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { type Lang, LANGS } from '@/lib/ai/schema';
import { LANGUAGE_NAMES, useT } from '@/lib/i18n';

/** The house of the logo, in the colour of the text around it. */
export function Mark({ className = 'h-9 w-10' }: { className?: string }) {
  return (
    <svg viewBox="55 92 712 652" className={className} aria-hidden>
      <path d="M352 92 712 246 466 394 106 240ZM55 283 440 447V744L55 580ZM114 373V508L218 553V417ZM277 443V578L382 623V487ZM500 443 767 283V352L708 388V511L767 476V580L648 651V424L559 477V704L500 740Z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

export function Header({ user, accounts }: { user: { name: string } | null; accounts: boolean }) {
  const { t, lang, setLang } = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links = [{ href: '/plan', name: t('navPlan') }, { href: '/how', name: t('navHow') }, ...(user ? [{ href: '/plans', name: t('navPlans') }] : [])];
  const signOut = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
    location.href = '/';
  };
  const item = 'flex min-h-11 items-center px-3 font-semibold text-white/90 hover:text-white hover:underline underline-offset-8 aria-[current=page]:text-[#ffca62]';
  return (
    <header className="no-print relative z-30 bg-blue text-white">
      <a href="#main" className="absolute left-2 top-2 z-50 -translate-y-20 bg-sun px-4 py-2 font-semibold text-ink focus:translate-y-0">{t('skip')}</a>
      <div className="mx-auto flex min-h-16 max-w-[1600px] items-center gap-2 px-3 sm:gap-4 sm:px-5">
        <Link href="/" className="flex items-center gap-2.5"><Mark /><span className="font-display text-xl font-bold leading-none tracking-tight">Niwahana<span lang="si" className="mt-1 block text-xs font-medium tracking-normal text-white/80">නිවහන</span></span></Link>
        <nav aria-label={t('menu')} className={`${open ? 'flex' : 'hidden'} absolute inset-x-0 top-full flex-col bg-blue p-3 shadow-lg max-lg:rounded-b-2xl lg:static lg:ml-4 lg:flex lg:flex-row lg:p-0 lg:shadow-none`}>
          {links.map((l) => <Link key={l.href} href={l.href} className={item} aria-current={path === l.href ? 'page' : undefined} onClick={() => setOpen(false)}>{l.name}</Link>)}
          {accounts && <span className="border-t border-white/20 lg:hidden">{user ? <button type="button" className={item} onClick={signOut}>{t('signOut')}</button> : <Link href="/login" className={item} onClick={() => setOpen(false)}>{t('signIn')}</Link>}</span>}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <label className="flex items-center"><span className="sr-only">{t('language')}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="min-h-10 rounded-lg border border-white/40 bg-blue px-2 font-semibold text-white">{LANGS.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}</select>
          </label>
          {accounts && <span className="hidden lg:block">{user ? <button type="button" className={item} onClick={signOut} title={user.name}>{t('signOut')}</button> : <Link href="/login" className={item}>{t('signIn')}</Link>}</span>}
          <button type="button" className="grid h-11 w-11 place-items-center lg:hidden" aria-expanded={open} aria-label={t('menu')} onClick={() => setOpen(!open)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
        </div>
      </div>
    </header>
  );
}
