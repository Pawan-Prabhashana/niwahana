'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, FilePenLine, Home, Mic, Square, RotateCcw } from 'lucide-react';
import { readStory } from '@/lib/ai/read';
import { type Lang, Story } from '@/lib/ai/schema';
import { type Needs, toNeeds } from '@/lib/house/changes';
import { useT } from '@/lib/i18n';
import { openSample, useStore } from '@/lib/store';

/** Asks the server's AI first. If there is none, or it fails, the story is read on the device. */
export async function readWithAi<R>(body: object, parse: (data: unknown) => R): Promise<{ value: R | null; state: 'ai' | 'off' | 'failed' }> {
  if (document.documentElement.dataset.ai !== 'on') return { value: null, state: 'off' };
  try {
    const res = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 503) return { value: null, state: 'off' };
    if (!res.ok) return { value: null, state: 'failed' };
    return { value: parse(await res.json()), state: 'ai' };
  } catch {
    return { value: null, state: 'failed' };
  }
}

interface Speech extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
  start(): void;
  stop(): void;
}

/** Listens to the microphone. `onText` hears every version of the sentence, and is told when it is complete. */
export function useSpeech(lang: Lang, onText: (t: string, end: boolean) => void, long = false) {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const [bad, setBad] = useState(false);
  const ref = useRef<Speech | null>(null);
  const heard = useRef(onText);
  heard.current = onText;
  useEffect(() => setCan('webkitSpeechRecognition' in window || 'SpeechRecognition' in window), []);
  useEffect(() => () => ref.current?.stop(), []);
  const toggle = () => {
    if (on) return ref.current?.stop();
    const w = window as unknown as Record<string, new () => Speech>;
    const s = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)();
    let words = '';
    let failed = false;
    s.lang = { en: 'en-GB', si: 'si-LK', ta: 'ta-LK' }[lang];
    s.interimResults = true;
    s.continuous = long;
    s.onresult = (e) => heard.current((words = Array.from(e.results, (r) => r[0].transcript).join(' ')), false);
    s.onerror = () => { failed = true; setBad(true); setOn(false); };
    s.onend = () => { setOn(false); if (words && !failed) heard.current(words, true); };
    ref.current = s;
    setBad(false);
    setOn(true);
    s.start();
  };
  return { can, on, bad, toggle };
}

export function SpeakButton({ lang, onText }: { lang: Lang; onText: (t: string) => void }) {
  const { t } = useT();
  const { can, on, bad, toggle } = useSpeech(lang, (s) => onText(s), true);
  if (!can) return null;
  return (
    <>
      <button type="button" className="btn btn-line" aria-pressed={on} onClick={toggle}>{on ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />} {t(on ? 'speakStop' : 'speak')}</button>
      {bad && <p role="alert" className="w-full text-[0.9375rem] text-clay">{t('speakNo')}</p>}
    </>
  );
}

export function Start({ onNeeds, onPhoto, onOpen }: { onOpen: () => void; onNeeds: (n: Needs, by: 'ai' | 'rules' | 'form' | 'failed') => void; onPhoto: () => void }) {
  const { t, lang } = useT();
  const last = useStore((s) => s.project);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const before = useRef('');

  const read = async (story = text) => {
    if (!story.trim()) return;
    setBusy(true);
    setEmpty(false);
    const { value, state } = await readWithAi({ task: 'story', text: story.slice(0, 2000), lang }, (d) => Story.parse((d as { story: unknown }).story));
    const got = value ?? readStory(story);
    setBusy(false);
    const found = got.rooms.length + [got.people, got.savings, got.monthly, got.moveIn, got.plot].filter((v) => v != null).length;
    if (!found) return setEmpty(true);
    onNeeds(toNeeds(got), state === 'ai' ? 'ai' : state === 'failed' ? 'failed' : 'rules');
  };
  const way = 'flex w-full items-center gap-3 py-3.5 text-left font-semibold text-blue hover:text-navy hover:underline underline-offset-4';

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-x-14 gap-y-10 px-5 py-10 lg:grid-cols-[1fr_18rem] lg:py-14">
      <form onSubmit={(e) => { e.preventDefault(); void read(); }}>
        <h1 className="text-3xl sm:text-4xl">{t('startTitle')}</h1>
        <p className="mt-3 max-w-prose text-lg text-soft">{t('startText')}</p>
        <label className="label mt-7" htmlFor="story">{t('storyLabel')}</label>
        <textarea id="story" className="field min-h-48 p-4 text-lg leading-relaxed" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('storyPlaceholder')} aria-describedby="privacy" />
        <p id="privacy" className="hint mt-1">{t('privacyNote')}</p>
        {empty && <p role="alert" className="mt-3 rounded-r-lg border-l-4 border-clay bg-card p-3">{t('storyNothing')}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="submit" className="btn btn-main min-w-44" disabled={busy || !text.trim()}>{t(busy ? 'storyReading' : 'storyRead')} <ArrowRight size={18} aria-hidden /></button>
          <SpeakButton lang={lang} onText={(s) => { if (!before.current) before.current = text; setText(s); }} />
          <button type="button" className="btn btn-quiet" onClick={() => setText(t('storyPlaceholder'))}>{t('storyExample')}</button>
        </div>
      </form>
      <aside className="lg:pt-2">
        <h2 className="text-xl">{t('otherWays')}</h2>
        <ul className="rows mt-2 border-y border-line">
          {last && <li><button type="button" className={way} onClick={onOpen}><RotateCcw size={20} aria-hidden /> {t('wayContinue')}</button></li>}
          <li><button type="button" className={way} onClick={() => { openSample(); onOpen(); }}><Home size={20} aria-hidden /> {t('waySample')}</button></li>
          <li><button type="button" className={way} onClick={onPhoto}><Camera size={20} aria-hidden /> {t('wayPhoto')}</button></li>
          <li><button type="button" className={way} onClick={() => onNeeds(toNeeds({ rooms: [] }), 'form')}><FilePenLine size={20} aria-hidden /> {t('wayForm')}</button></li>
        </ul>
      </aside>
    </div>
  );
}
