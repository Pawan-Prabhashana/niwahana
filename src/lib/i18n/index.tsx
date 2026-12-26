'use client';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { type Project, type Room, SLAB_ID } from '../house/types';
import type { Lang } from '../ai/schema';
import { type Dictionary, en, type Key } from './en';
import { si } from './si';
import { ta } from './ta';

const ALL: Record<Lang, Dictionary> = { en, si, ta };
export const LANGUAGE_NAMES: Record<Lang, string> = { en: 'English', si: 'සිංහල', ta: 'தமிழ்' };
export type T = (key: Key, values?: Record<string, string | number>) => string;

export const translate = (lang: Lang): T => (key, values) => {
  const text = ALL[lang][key] ?? en[key];
  return values ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m)) : text;
};

const Context = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: T }>({ lang: 'en', setLang: () => {}, t: translate('en') });

/** The language is kept in a cookie, so the server sends the right one the first time. */
export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, set] = useState(initial);
  const setLang = useCallback((l: Lang) => {
    set(l);
    document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang, t: translate(lang) }), [lang, setLang]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useT = () => useContext(Context);

/** "Bedroom 2", "Upstairs bedroom", or the name the family gave it. */
export function partName(t: T, p: Pick<Project, 'rooms'>, id: string): string {
  if (id === SLAB_ID) return t('slab');
  const r = p.rooms.find((q) => q.id === id);
  if (!r) return id;
  return roomName(t, p.rooms, r);
}
export function roomName(t: T, rooms: Pick<Room, 'kind' | 'floor' | 'name'>[], r: Pick<Room, 'kind' | 'floor' | 'name'>): string {
  if (r.name) return r.name;
  const same = rooms.filter((q) => q.kind === r.kind && q.floor === r.floor);
  const n = same.length > 1 ? ` ${same.indexOf(r) + 1}` : '';
  const base = t(r.kind);
  return (r.floor ? t('upstairs', { room: base === base.toLowerCase() ? base : base.charAt(0).toLowerCase() + base.slice(1) }) : base) + n;
}

export const n1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
export const whole = (v: number) => Math.round(v).toLocaleString('en-US');
