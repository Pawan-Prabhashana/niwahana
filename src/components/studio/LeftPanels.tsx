'use client';
import { useState } from 'react';
import { Check, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { type Change, Changes } from '@/lib/ai/schema';
import { readChange } from '@/lib/ai/read';
import { addRoom, applyChanges, partInfo, PERCH } from '@/lib/house/changes';
import { costSheet } from '@/lib/house/costs';
import { resizeBest } from '@/lib/house/improve';
import { type Finish, type Project, type RoadSide, type Room, ROOM_KINDS, type RoomKind, SLAB_ID } from '@/lib/house/types';
import { n1, partName, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { NumberField } from '../ui';
import { readWithAi, SpeakButton } from './Start';
import { describeChange, earlyName, lakhs } from './words';

/** The sample family keeps its test prices until its house is changed. */
const own = (p: Project): Project => ({ ...p, sample: false });

export function RoomsPanel() {
  const { t } = useT();
  const { project: p, house, selected, select, edit, view } = useStore();
  const [kind, setKind] = useState<RoomKind>('bedroom');
  const [full, setFull] = useState(false);
  if (!p) return null;
  const change = (id: string, x: Partial<Room>, keep = false) => edit((q) => ({ ...(keep ? q : own(q)), rooms: q.rooms.map((r) => (r.id === id ? { ...r, ...x } : r)) }));
  /** Rooms attached to the side that moves go with it. When that is impossible the size still changes, and the plan says what is wrong. */
  const size = (id: string, x: { w?: number; d?: number }) => edit((q) => resizeBest(own(q), id, [x]) ?? { ...own(q), rooms: q.rooms.map((r) => (r.id === id ? { ...r, ...x } : r)) });
  const add = (floor: 0 | 1) => {
    const next = addRoom(own(p), kind, floor, p.family.moveIn + 36);
    setFull(!next);
    if (next) {
      edit(() => next);
      select(next.rooms.at(-1)!.id);
    }
  };
  const due = (id: string, v: number) => edit((q) => applyChanges(q, [{ type: 'due', part: id, op: 'set', value: v }]));
  return (
    <div className="p-5">
      {view === '2d' && <p className="hint mb-3">{t('plan2dHelp')}</p>}
      <ul className="rows border-y border-line">
        {p.rooms.map((r) => {
          const open = selected === r.id;
          const c = house?.ranges[r.id];
          return (
            <li key={r.id}>
              <button type="button" aria-expanded={open} onClick={() => select(open ? null : r.id)} className="flex w-full items-baseline justify-between gap-3 py-3 text-left hover:text-blue">
                <span className="font-semibold">{partName(t, p, r.id)}</span>
                <span className="num text-[0.9375rem] text-soft">{r.built ? t('built') : c ? lakhs(t, c.mid) : ''}</span>
              </button>
              {open && (
                <div className="grid grid-cols-2 gap-x-3 gap-y-4 pb-5">
                  <NumberField label={t('widthM')} unit={t('unitMetres')} value={r.w} min={1.2} max={9} step={0.1} onChange={(v) => v && size(r.id, { w: Math.round(v * 10) / 10 })} />
                  <NumberField label={t('depthM')} unit={t('unitMetres')} value={r.d} min={1.2} max={9} step={0.1} onChange={(v) => v && size(r.id, { d: Math.round(v * 10) / 10 })} />
                  {!r.built && <NumberField label={t('needBy')} value={Math.round(r.due)} min={1} max={600} onChange={(v) => v && due(r.id, v)} />}
                  {!r.built && <NumberField label={t('quote')} unit={t('unitLakhs')} value={r.quote ?? null} step={0.1} max={2000} onChange={(v) => change(r.id, { quote: v || undefined }, true)} />}
                  <div className="col-span-2">
                    <label className="label" htmlFor={`name-${r.id}`}>{t('roomName')} <span className="font-normal text-soft">({t('optional')})</span></label>
                    <input id={`name-${r.id}`} className="field" maxLength={30} value={r.name ?? ''} onChange={(e) => change(r.id, { name: e.target.value || undefined }, true)} />
                  </div>
                  <label className="col-span-2 flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-blue" checked={!!r.built} onChange={(e) => change(r.id, { built: e.target.checked || undefined })} /> {t('built')}</label>
                  <button type="button" className="btn btn-quiet col-span-2 justify-start !text-clay" onClick={() => { edit((q) => applyChanges(q, [{ type: 'removeRoom', part: r.id }])); select(null); }}><Trash2 size={17} aria-hidden /> {t('removeRoom', { room: partName(t, p, r.id) })}</button>
                </div>
              )}
            </li>
          );
        })}
        {p.slab && (
          <li>
            <button type="button" aria-expanded={selected === SLAB_ID} onClick={() => select(selected === SLAB_ID ? null : SLAB_ID)} className="flex w-full items-baseline justify-between gap-3 py-3 text-left hover:text-blue">
              <span className="font-semibold">{t('slab')}</span><span className="num text-[0.9375rem] text-soft">{p.slab.built ? t('built') : house?.ranges[SLAB_ID] ? lakhs(t, house.ranges[SLAB_ID].mid) : ''}</span>
            </button>
            {selected === SLAB_ID && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 pb-5">
                <NumberField label={t('needBy')} value={Math.round(p.slab.due)} min={1} max={600} onChange={(v) => v && due(SLAB_ID, v)} />
                <NumberField label={t('quote')} unit={t('unitLakhs')} value={p.slab.quote ?? null} step={0.1} max={2000} onChange={(v) => edit((q) => ({ ...q, slab: { ...q.slab!, quote: v || undefined } }))} />
                <div><label className="label" htmlFor="stairs">{t('stairsSide')}</label><select id="stairs" className="field" value={p.slab.stairs} onChange={(e) => edit((q) => ({ ...q, slab: { ...q.slab!, stairs: e.target.value as 'left' | 'right' } }))}><option value="left">{t('left')}</option><option value="right">{t('right')}</option></select></div>
                <fieldset className="col-span-2"><legend className="label">{t('slabOver')}</legend>
                  {p.rooms.filter((r) => r.floor === 0).map((r) => <label key={r.id} className="flex min-h-9 items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-blue" checked={p.slab!.over.includes(r.id)} disabled={p.slab!.over.length === 1 && p.slab!.over[0] === r.id} onChange={(e) => edit((q) => ({ ...own(q), slab: { ...q.slab!, over: e.target.checked ? [...q.slab!.over, r.id] : q.slab!.over.filter((x) => x !== r.id) } }))} /> {partName(t, p, r.id)}</label>)}
                </fieldset>
              </div>
            )}
          </li>
        )}
      </ul>
      <div className="mt-5">
        <label className="label" htmlFor="add">{t('addRoom')}</label>
        <select id="add" className="field" value={kind} onChange={(e) => setKind(e.target.value as RoomKind)}>{ROOM_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}</select>
        <div className="mt-2 grid grid-cols-2 gap-2">{([0, 1] as const).map((f) => <button key={f} type="button" className="btn btn-line" onClick={() => add(f)}><Plus size={17} aria-hidden /> {t(f ? 'upperFloor' : 'groundFloor')}</button>)}</div>
        {full && <p role="alert" className="mt-2 text-clay">{t('ideasNone')}</p>}
      </div>
    </div>
  );
}

export function FamilyPanel() {
  const { t } = useT();
  const { project: p, edit } = useStore();
  if (!p) return null;
  const fam = (x: Partial<Project['family']>) => edit((q) => ({ ...q, family: { ...q.family, ...x } }));
  const m2 = p.plot.w * p.plot.d;
  return (
    <div className="grid gap-5 p-5">
      <div><label className="label" htmlFor="title">{t('planName')}</label><input id="title" className="field" maxLength={60} value={p.title} placeholder={t('unnamed')} onChange={(e) => edit((q) => ({ ...q, title: e.target.value }), { quiet: true })} /></div>
      <NumberField label={t('people')} value={p.family.people} min={1} max={20} onChange={(v) => v && fam({ people: Math.round(v) })} />
      <NumberField label={t('savings')} unit={t('unitLakhs')} value={p.family.savings} step={0.5} onChange={(v) => fam({ savings: v ?? 0 })} />
      <NumberField label={t('monthly')} unit={t('unitLakhs')} value={p.family.monthly} step={0.05} onChange={(v) => fam({ monthly: v ?? 0 })} />
      <NumberField label={t('rent')} unit={t('unitLakhs')} value={p.family.rent} step={0.05} onChange={(v) => fam({ rent: v ?? 0 })} />
      <NumberField label={t('moveIn')} unit={t('unitMonths')} value={p.family.moveIn} min={1} max={600} onChange={(v) => v && edit((q) => applyChanges(q, [{ type: 'moveIn', op: 'set', value: v }]))} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label={t('landWidth')} unit={t('unitMetres')} value={p.plot.w} min={6} max={100} step={0.1} onChange={(v) => v && edit((q) => ({ ...q, plot: { ...q.plot, w: v } }))} />
        <NumberField label={t('landDepth')} unit={t('unitMetres')} value={p.plot.d} min={8} max={100} step={0.1} onChange={(v) => v && edit((q) => ({ ...q, plot: { ...q.plot, d: v } }))} />
        <p className="hint col-span-2">{t('landArea', { p: n1(m2 / PERCH), m: Math.round(m2) })}</p>
      </div>
      <div><label className="label" htmlFor="road2">{t('roadSide')}</label><select id="road2" className="field" value={p.plot.road} onChange={(e) => edit((q) => ({ ...q, plot: { ...q.plot, road: e.target.value as RoadSide } }))}>{(['north', 'east', 'south', 'west'] as const).map((r) => <option key={r} value={r}>{t(r)}</option>)}</select></div>
      <fieldset><legend className="label">{t('finish')}</legend>{(['basic', 'standard'] as const).map((f) => <label key={f} className="flex min-h-10 items-center gap-2"><input type="radio" name="fin" className="h-5 w-5 accent-blue" checked={p.finish === f} onChange={() => edit((q) => ({ ...own(q), finish: f as Finish }))} /> {t(f)}</label>)}</fieldset>
    </div>
  );
}

export function WhatIfPanel() {
  const { t, lang } = useT();
  const { project: p, plan, before, whatIf, undo, busy, house } = useStore();
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [got, setGot] = useState<{ changes: Change[]; by: 'ai' | 'rules' } | null>(null);
  if (!p) return null;
  const read = async (say: string) => {
    if (!say.trim()) return;
    setText(say);
    setReading(true);
    const parts = partInfo(p);
    const { value } = await readWithAi({ task: 'change', text: say.slice(0, 600), lang, parts: parts.filter((x) => !x.built).map((x) => ({ id: x.id, name: partName(t, p, x.id), due: x.due })) }, (d) => Changes.parse(d).changes);
    const known = new Set(parts.map((x) => x.id));
    // The AI can only point at rooms that exist.
    const ai = value?.filter((c) => !('part' in c) || known.has(c.part));
    setGot(ai?.length ? { changes: ai, by: 'ai' } : { changes: readChange(say, parts, p.family.moveIn), by: 'rules' });
    setReading(false);
  };
  const was = before?.plan.best;
  const is = plan?.best;
  const lines: string[] = [];
  if (before && plan && !busy) {
    if (was && !is) lines.push(t('wasFits'));
    if (!was && is) lines.push(t('nowFits'));
    if (was && is) {
      const d = is.total - was.total;
      lines.push(Math.abs(d) < 0.05 ? t('costSame') : t(d > 0 ? 'costUp' : 'costDown', { n: n1(Math.abs(d)) }));
      for (const id of Object.keys(is.stageOf)) {
        if (!(id in was.stageOf)) lines.push(t('addedPart', { room: partName(t, p, id), n: is.stageOf[id] + 1 }));
        else if (was.stageOf[id] !== is.stageOf[id]) lines.push(t('movedStage', { room: partName(t, p, id), a: was.stageOf[id] + 1, b: is.stageOf[id] + 1 }));
      }
      for (const id of Object.keys(was.stageOf)) if (!(id in is.stageOf)) lines.push(t('removedPart', { room: partName(t, before.project, id) }));
      for (const e of is.early) if (!was.early.includes(e)) lines.push(t('nowEarly', { what: earlyName(t, p, e) }));
      for (const e of was.early) if (!is.early.includes(e)) lines.push(t('notEarly', { what: earlyName(t, before.project, e) }));
    }
  }
  void house;
  return (
    <div className="p-5">
      <form onSubmit={(e) => { e.preventDefault(); void read(text); }}>
        <label className="label !text-lg font-display" htmlFor="whatif">{t('whatIfTitle')}</label>
        <textarea id="whatif" className="field min-h-24 !bg-sky p-3 text-lg" maxLength={600} value={text} placeholder={t('whatIfPlaceholder')} onChange={(e) => { setText(e.target.value); setGot(null); }} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="submit" className="btn btn-main" disabled={reading || !text.trim()}>{t(reading ? 'storyReading' : 'whatIfRead')}</button>
          <SpeakButton lang={lang} onText={(s) => { setText(s); setGot(null); }} />
        </div>
      </form>
      <div aria-live="polite">
        {got && !got.changes.length && <p className="mt-4 border-l-4 border-clay bg-page p-3">{t('whatIfNothing')}</p>}
        {got && got.changes.length > 0 && (
          <div className="mt-6">
            <h3 className="text-lg">{t('whatIfUnderstood')}</h3>
            <dl className="rows mt-2 border-y border-line">
              {got.changes.map((c, i) => {
                const d = describeChange(t, p, c);
                return <div key={i} className="grid grid-cols-[1fr_auto] gap-3 py-2.5"><dt>{d.label}</dt><dd className="num text-right">{d.from && <del className="mr-2 text-clay">{d.from}</del>}<strong>{d.to}</strong></dd></div>;
              })}
            </dl>
            <p className="hint mt-1">{t(got.by === 'ai' ? 'readByAi' : 'readByRules')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-main" onClick={() => { whatIf(got.changes); setGot(null); setText(''); }}><Check size={18} aria-hidden /> {t('whatIfYes')}</button>
              <button type="button" className="btn btn-line" onClick={() => { setGot(null); document.getElementById('whatif')?.focus(); }}>{t('whatIfNo')}</button>
            </div>
          </div>
        )}
        {!got && lines.length > 0 && (
          <div className="mt-6 border-t-4 border-sun bg-page p-4">
            <h3 className="text-lg">{t('whatIfResult')}</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
            <button type="button" className="btn btn-line mt-3" onClick={undo}><RotateCcw size={17} aria-hidden /> {t('undoWhatIf')}</button>
          </div>
        )}
      </div>
      {!got && (
        <div className="mt-7">
          <h2 className="text-base">{t('whatIfTry')}</h2>
          <ul className="rows mt-1 border-y border-line">{(['ex1', 'ex2', 'ex3', 'ex4'] as const).map((k) => <li key={k}><button type="button" className="w-full py-2.5 text-left text-blue hover:underline underline-offset-4" onClick={() => void read(t(k))}>{t(k)}</button></li>)}</ul>
        </div>
      )}
    </div>
  );
}

export const officialSheet = (p: Project) => costSheet({ ...p, sample: false });
