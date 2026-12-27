'use client';
import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, LoaderCircle, Mic, Sparkles, Square, Undo2, X } from 'lucide-react';
import { type Home, known, readCommand } from '@/lib/ai/command';
import { type Command, Commands, type Lang } from '@/lib/ai/schema';
import { partInfo, PERCH } from '@/lib/house/changes';
import { area } from '@/lib/house/geometry';
import { moveRoom, resizeBest, swapRooms } from '@/lib/house/improve';
import { scores } from '@/lib/house/score';
import { type Project, SLAB_ID } from '@/lib/house/types';
import { n1, partName, type T, useT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import { useStore, useViewer } from '@/lib/store';
import { stagesFromDates } from '../HouseView';
import { readWithAi, useSpeech } from './Start';
import { aboutRoom, clock, describeChange, monthNo } from './words';

const TRY = ['as1', 'as2', 'as3', 'as4', 'as5', 'as6'] as const;

/** Answers from the plan itself. Nothing here is guessed or written by a language model. */
function answer(t: T, c: Extract<Command, { do: 'answer' }>): string {
  const { project, plan, house } = useStore.getState();
  const p = project!;
  const best = plan?.best;
  const room = c.room ? partName(t, p, c.room) : '';
  switch (c.about) {
    case 'cost': {
      if (!c.room) return answer(t, { do: 'answer', about: 'total' });
      if (p.rooms.find((r) => r.id === c.room)?.built) return t('aBuilt', { room });
      const r = house?.ranges[c.room];
      return r ? t('aCost', { room, n: n1(r.mid), a: n1(r.low), b: n1(r.high) }) : t('aNoPlan');
    }
    case 'total': return best ? t('aTotal', { n: n1(best.total), s: best.stages.length }) : t('aNoPlan');
    case 'moveIn': {
      if (!best) return t('aNoPlan');
      const s = c.room ? best.stageOf[c.room] : undefined;
      if (c.room && s === undefined) return t('aBuilt', { room });
      return s ? t('aRoomWhen', { room, s: s + 1, n: monthNo(best.stages[s].month) }) : t('aMoveIn', { n: monthNo(best.moveIn) });
    }
    case 'finish': return best ? t('aFinish', { n: monthNo(best.finish) }) : t('aNoPlan');
    case 'size': {
      const r = p.rooms.find((q) => q.id === c.room);
      return r ? t('aSize', { room, w: n1(r.w), d: n1(r.d), m: n1(area(r)) }) : t('aSizeAll', { m: Math.round(p.rooms.reduce((s, q) => s + area(q), 0)), p: n1((p.plot.w * p.plot.d) / PERCH) });
    }
    case 'light': case 'air':
      if (c.room) return aboutRoom(t, p, c.room, c.about);
      return answer(t, { do: 'answer', about: c.about === 'light' ? 'best' : 'worst' });
    case 'best': case 'worst': {
      const list = Object.entries(scores(p).rooms).filter(([, s]) => s.want).sort((a, b) => a[1].daylight / a[1].want - b[1].daylight / b[1].want);
      const [id, s] = list.at(c.about === 'best' ? -1 : 0)!;
      return t(c.about === 'best' ? 'aBest' : 'aWorst', { room: partName(t, p, id), d: n1(s.daylight) });
    }
    case 'privacy': {
      const { seen } = scores(p);
      return seen.length ? t('aPrivacy', { list: seen.map((id) => partName(t, p, id)).join(', ') }) : t('aPrivacyGood');
    }
    case 'safe': return t('aSafe');
    case 'stages': return best ? t('aStages', { n: best.stages.length }) : t('aNoPlan');
    case 'help': return t('aHelp');
  }
}

/** Does one command and says what happened. */
function act(t: T, c: Command): { text: string; edited?: boolean; tries?: boolean; design?: boolean } {
  const s = useStore.getState();
  const v = useViewer.getState();
  const p = s.project!;
  const name = (id: string) => partName(t, p, id);
  const own = (q: Project): Project => ({ ...q, sample: undefined });
  const stageOf = s.plan?.best?.stageOf ?? stagesFromDates(p);
  const count = Math.max(1, ...Object.values(stageOf).map((n) => n + 1));
  const now = Math.min(s.stage, count - 1);
  switch (c.do) {
    case 'go': {
      const r = p.rooms.find((q) => q.id === c.room)!;
      // A room of a later stage can be visited too. The house then shows that stage.
      const need = r.built ? 0 : (stageOf[c.room] ?? 0);
      if (need > now) s.setStage(need);
      s.setView('walk');
      v.visit(c.room);
      return { text: t('rGo', { room: name(c.room) }) };
    }
    case 'view':
      s.setView(c.view === 'plan' ? '2d' : c.view === 'above' ? '3d' : 'walk');
      if (c.view === 'tour') v.visit('tour');
      return { text: t(c.view === 'plan' ? 'rPlan' : c.view === 'above' ? 'rAbove' : c.view === 'tour' ? 'rTour' : 'rWalk') };
    case 'stage': {
      const n = Math.max(0, Math.min(count - 1, c.stage === 'next' ? now + 1 : c.stage === 'back' ? now - 1 : c.stage === 'first' ? 0 : c.stage === 'last' ? count - 1 : c.stage - 1));
      s.setStage(n);
      return { text: t('rStage', { n: n + 1 }) };
    }
    case 'time':
      if (s.view === '2d') s.setView('3d');
      v.set({ hour: c.hour });
      return { text: t('rTime', { h: clock(c.hour) }) };
    case 'show':
      if (s.view === '2d' || (s.view === 'walk' && c.what !== 'around')) s.setView('3d');
      v.set(c.what === 'around' ? { around: { orbit: c.on, walk: c.on } } : { [c.what]: c.on });
      return { text: t(`r${c.what[0].toUpperCase()}${c.what.slice(1)}${c.on ? 'On' : 'Off'}` as Key) };
    case 'size': {
      const r = p.rooms.find((q) => q.id === c.room)!;
      const cap = (n: number) => Math.round(Math.max(1.2, Math.min(9, n)) * 10) / 10;
      const by = c.by ?? 0;
      const half = Math.round(by * 6) / 10;
      const sizes = c.w || c.d ? [{ ...(c.w && { w: cap(c.w) }), ...(c.d && { d: cap(c.d) }) }] : c.side ? [{ [c.side]: cap(r[c.side] + by) }] : [{ w: cap(r.w + half), d: cap(r.d + half) }, { d: cap(r.d + by) }, { w: cap(r.w + by) }];
      const next = resizeBest(p, c.room, sizes);
      const q = next?.rooms.find((o) => o.id === c.room);
      if (next && q && (q.w !== r.w || q.d !== r.d)) {
        s.edit(() => own(next));
        s.select(c.room);
        return { text: t('rSize', { room: name(c.room), w: n1(q.w), d: n1(q.d) }), edited: true };
      }
      return { text: t('rSizeNo', { room: name(c.room) }) };
    }
    case 'move': case 'swap': {
      const next = c.do === 'move' ? moveRoom(p, c.room, c.to) : swapRooms(p, c.room, c.with);
      if (!next) return { text: c.do === 'move' ? t('rMoveNo', { room: name(c.room) }) : t('rSwapNo') };
      s.edit(() => own(next));
      return { text: c.do === 'move' ? t('rMove', { room: name(c.room) }) : t('rSwap', { a: name(c.room), b: name(c.with) }), edited: true };
    }
    case 'style':
      if (s.view === '2d') s.setView('3d');
      s.edit((q) => ({ ...q, style: { ...q.style, ...c.style } }));
      return { text: t('rStyle'), edited: true };
    case 'improve':
      s.improve(c.goal);
      return { text: t('rImprove'), design: true };
    case 'undo':
      if (!s.past.length) return { text: t('rUndoNo') };
      s.undo();
      return { text: t('rUndo') };
    case 'change': {
      const d = describeChange(t, p, c.change);
      s.whatIf([c.change]);
      return { text: t('rChange', { what: `${d.label}, ${d.to}` }), edited: true };
    }
    case 'answer': return { text: answer(t, c), tries: c.about === 'help' };
  }
}

/** Reads the answer aloud when the question was spoken and the device has a voice for the language. */
function say(text: string, lang: Lang) {
  const synth = window.speechSynthesis;
  const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
  if (!voice) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  synth.speak(u);
}

/** The line under the house: type or speak, and the house does it. `onDesign` opens the panel with better versions. */
export function Assistant({ onDesign }: { onDesign: () => void }) {
  const { t, lang } = useT();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ lines: string[]; edited: boolean; tries: boolean; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const spoken = useRef(false);
  const count = useRef(0);
  const undo = useStore((s) => s.undo);

  const run = async (words: string) => {
    const p = useStore.getState().project;
    if (!words.trim() || !p || busy) return;
    setOpen(false);
    const home: Home = { rooms: p.rooms, parts: partInfo(p), moveIn: p.family.moveIn };
    let list = known(readCommand(words, home), home);
    if (!list.length) {
      // The rules did not understand. A language model may, when the site has one.
      setBusy(true);
      const { value } = await readWithAi({ task: 'command', text: words.slice(0, 400), lang, parts: [...p.rooms.map((r) => ({ id: r.id, name: partName(t, p, r.id) })), ...(p.slab ? [{ id: SLAB_ID, name: t('slab') }] : [])] }, (d) => Commands.parse(d).commands);
      list = known(value ?? [], home);
      setBusy(false);
    }
    const done = list.map((c) => act(t, c));
    if (done.some((d) => d.design)) onDesign();
    const lines = done.length ? done.map((d) => d.text) : [t('rNone')];
    setReply({ lines, edited: done.some((d) => d.edited), tries: !done.length || done.some((d) => d.tries), n: ++count.current });
    if (spoken.current) say(lines.join(' '), lang);
    spoken.current = false;
    setText('');
  };
  // An answer stays long enough to be read, then makes space for the house again.
  useEffect(() => {
    if (!reply || reply.tries) return;
    const i = setTimeout(() => setReply(null), 5000 + reply.lines.join(' ').length * 70);
    return () => clearTimeout(i);
  }, [reply]);

  const ear = useSpeech(lang, (words, end) => {
    setText(words);
    if (end && words.trim()) {
      spoken.current = true;
      void run(words);
    }
  });
  const chips = (
    <ul className="flex flex-wrap gap-1.5">
      {TRY.map((k) => <li key={k}><button type="button" className="min-h-9 rounded-full border border-line bg-card px-3 text-left text-[0.9375rem] font-medium text-blue transition-colors hover:border-blue hover:bg-sky" onMouseDown={(e) => e.preventDefault()} onClick={() => void run(t(k))}>{t(k)}</button></li>)}
    </ul>
  );

  return (
    <div className="relative border-t border-line bg-card px-3 py-2">
      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-full z-20 flex justify-center pb-3">
        {reply && (
          <div key={reply.n} className="pop pointer-events-auto flex max-w-xl items-start gap-3 rounded-2xl bg-deep/95 py-3 pl-4 pr-2 text-white shadow-xl">
            <Sparkles size={19} className="mt-1 shrink-0 text-sun" aria-hidden />
            <div className="min-w-0 space-y-1">{reply.lines.map((l, i) => <p key={i}>{l}</p>)}{reply.tries && <div className="pt-2">{chips}</div>}</div>
            {reply.edited && <button type="button" className="btn !min-h-9 shrink-0 !px-3 !py-1 text-white hover:bg-white/15" onClick={() => { undo(); setReply(null); }}><Undo2 size={17} aria-hidden /> {t('undo')}</button>}
            <button type="button" className="btn !min-h-9 shrink-0 !px-2 !py-1 text-white/80 hover:bg-white/15" aria-label={t('close')} onClick={() => setReply(null)}><X size={17} aria-hidden /></button>
          </div>
        )}
      </div>
      {open && !text && !reply && <div className="absolute inset-x-3 bottom-full z-10 mb-2 rounded-xl bg-card p-3 shadow-xl ring-1 ring-line">{chips}</div>}
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run(text); }}>
        <label htmlFor="assistant" className="sr-only">{t('asTitle')}</label>
        <div className="relative min-w-0 grow">
          <Sparkles size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-blue" aria-hidden />
          <input id="assistant" ref={input} className="field !min-h-11 !rounded-full !bg-sky !pl-10 !pr-4" autoComplete="off" maxLength={400} value={text} placeholder={t('asPlaceholder')} onChange={(e) => setText(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && (setOpen(false), setReply(null))} />
        </div>
        {ear.can && <button type="button" className={`btn !min-h-11 !min-w-11 !rounded-full !px-0 ${ear.on ? 'bg-clay text-white' : 'btn-line'}`} aria-pressed={ear.on} aria-label={t(ear.on ? 'speakStop' : 'speak')} title={t(ear.on ? 'speakStop' : 'speak')} onClick={ear.toggle}>{ear.on ? <Square size={15} aria-hidden /> : <Mic size={18} aria-hidden />}</button>}
        <button type="submit" className="btn btn-main !min-h-11 !rounded-full max-sm:!min-w-11 max-sm:!px-0" disabled={busy || !text.trim()}>{busy ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <CornerDownLeft size={18} aria-hidden />}<span className="max-sm:sr-only">{t(busy ? 'asThinking' : 'asSend')}</span></button>
      </form>
      {ear.bad && <p role="alert" className="mt-1 text-[0.9375rem] text-clay">{t('speakNo')}</p>}
    </div>
  );
}
