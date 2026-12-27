'use client';
import { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { countParts, type Needs, PERCH } from '@/lib/house/changes';
import { type Finish, type RoadSide, ROOM_KINDS, type RoomKind } from '@/lib/house/types';
import { n1, roomName, useT } from '@/lib/i18n';
import { NumberField } from '../ui';

export function NeedsForm({ value, by, onBack, onDone }: { value: Needs; by: 'ai' | 'rules' | 'form' | 'failed'; onBack: () => void; onDone: (n: Needs, o: { road: RoadSide; finish: Finish }) => void }) {
  const { t } = useT();
  const [n, set] = useState(value);
  const [road, setRoad] = useState<RoadSide>('south');
  const [finish, setFinish] = useState<Finish>('standard');
  const [kind, setKind] = useState<RoomKind>('bedroom');
  const put = (p: Partial<Needs>) => set({ ...n, ...p });
  const guess = (k: string) => (by !== 'form' && n.guessed.includes(k) ? <span className="text-clay">{t('needsGuess')}</span> : undefined);
  const touch = (k: string) => n.guessed.filter((g) => g !== k);
  const m2 = n.plot.w * n.plot.d;
  const parts = countParts(n.wishes);
  const first = n.wishes.filter((w) => !w.built && w.due <= n.moveIn).length;
  const tooMany = parts > 8 && (parts > 11 || parts - Math.min(4, first) > 7);
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10">
      <h1 className="text-3xl sm:text-4xl">{t('needsTitle')}</h1>
      <p className="mt-2 max-w-prose text-lg text-soft">{t('needsText')}</p>
      {by !== 'form' && <p className="mt-3 inline-block bg-sky px-3 py-1 text-[0.9375rem] font-semibold text-navy">{t(by === 'ai' ? 'readByAi' : 'readByRules')}</p>}
      {by === 'failed' && <p className="mt-2 text-[0.9375rem] text-soft">{t('aiFailed')}</p>}
      <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <section aria-labelledby="fam" className="grid content-start gap-5 sm:grid-cols-2">
          <h2 id="fam" className="text-xl sm:col-span-2">{t('tabFamily')}</h2>
          <NumberField label={t('people')} value={n.people} min={1} max={20} onChange={(v) => put({ people: Math.round(v ?? 1), guessed: touch('people') })} note={guess('people')} />
          <NumberField label={t('moveIn')} value={n.moveIn} unit={t('unitMonths')} min={1} max={600} onChange={(v) => { if (v) put({ moveIn: v, wishes: n.wishes.map((w) => (w.due === n.moveIn ? { ...w, due: v } : w)), guessed: touch('moveIn') }); }} note={guess('moveIn')} />
          <NumberField label={t('savings')} value={n.savings} unit={t('unitLakhs')} step={0.5} onChange={(v) => put({ savings: v ?? 0, guessed: touch('savings') })} note={guess('savings')} />
          <NumberField label={t('monthly')} value={n.monthly} unit={t('unitLakhs')} step={0.05} onChange={(v) => put({ monthly: v ?? 0, guessed: touch('monthly') })} note={guess('monthly')} />
          <NumberField label={t('rent')} value={n.rent} unit={t('unitLakhs')} step={0.05} onChange={(v) => put({ rent: v ?? 0, guessed: touch('rent') })} note={guess('rent')} />
          <div>
            <label className="label" htmlFor="road">{t('roadSide')}</label>
            <select id="road" className="field" value={road} onChange={(e) => setRoad(e.target.value as RoadSide)}>{(['north', 'east', 'south', 'west'] as const).map((r) => <option key={r} value={r}>{t(r)}</option>)}</select>
          </div>
          <NumberField label={t('landWidth')} value={n.plot.w} unit={t('unitMetres')} min={6} max={100} step={0.1} onChange={(v) => v && put({ plot: { ...n.plot, w: v }, guessed: touch('shape').filter((g) => g !== 'plot') })} note={guess('plot') ?? guess('shape')} />
          <NumberField label={t('landDepth')} value={n.plot.d} unit={t('unitMetres')} min={8} max={100} step={0.1} onChange={(v) => v && put({ plot: { ...n.plot, d: v }, guessed: touch('shape').filter((g) => g !== 'plot') })} hint={t('landArea', { p: n1(m2 / PERCH), m: Math.round(m2) })} />
          <fieldset className="sm:col-span-2">
            <legend className="label">{t('finish')}</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-1">{(['basic', 'standard'] as const).map((f) => <label key={f} className="flex min-h-10 items-center gap-2"><input type="radio" name="finish" className="h-5 w-5 accent-blue" checked={finish === f} onChange={() => setFinish(f)} /> {t(f)}</label>)}</div>
          </fieldset>
        </section>
        <section aria-labelledby="rooms">
          <h2 id="rooms" className="text-xl">{t('rooms')}</h2>
          <ul className="rows mt-3 border-y border-line">
            {n.wishes.map((w, i) => {
              const name = roomName(t, n.wishes, w);
              const edit = (p: Partial<typeof w>) => put({ wishes: n.wishes.map((q, j) => (j === i ? { ...q, ...p } : q)) });
              return (
                <li key={i} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 py-2.5">
                  <span className="font-semibold">{name}</span>
                  {w.built ? <span className="text-[0.9375rem] font-semibold text-leaf">{t('built')}</span> : (
                    <label className="flex items-center gap-2 text-[0.9375rem]"><span className="text-soft">{t('needBy')}</span>
                      <input type="number" min={1} max={600} className="field num !w-20" value={w.due} onChange={(e) => edit({ due: Math.min(600, Math.max(0, +e.target.value)) })} />
                    </label>
                  )}
                  <button type="button" className="btn btn-quiet" aria-label={t('removeRoom', { room: name })} onClick={() => put({ wishes: n.wishes.filter((_, j) => j !== i) })}><Trash2 size={18} aria-hidden /></button>
                  <label className="col-span-3 flex w-fit items-center gap-2 text-[0.9375rem] text-soft"><input type="checkbox" className="h-4 w-4 accent-blue" checked={!!w.built} onChange={(e) => edit({ built: e.target.checked || undefined, due: e.target.checked ? 0 : n.moveIn })} /> {t('built')}</label>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="grow"><span className="label">{t('addRoom')}</span><select className="field" value={kind} onChange={(e) => setKind(e.target.value as RoomKind)}>{ROOM_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></label>
            {([0, 1] as const).map((f) => <button key={f} type="button" className="btn btn-line" onClick={() => put({ wishes: [...n.wishes, { kind, floor: f, due: n.moveIn + (f ? 72 : 36) }].sort((a, b) => a.floor - b.floor) })}><Plus size={18} aria-hidden /> {t(f ? 'upperFloor' : 'groundFloor')}</button>)}
          </div>
          {tooMany && <p role="alert" className="mt-4 rounded-r-lg border-l-4 border-clay bg-card p-3">{t('tooManyWishes')}</p>}
        </section>
      </div>
      <div className="mt-10 flex flex-wrap gap-3 border-t border-line pt-6">
        <button type="button" className="btn btn-main" disabled={tooMany || !n.wishes.some((w) => w.kind === 'living')} onClick={() => onDone(n, { road, finish })}>{t('needsGo')} <ArrowRight size={18} aria-hidden /></button>
        <button type="button" className="btn btn-line" onClick={onBack}>{t('needsBack')}</button>
      </div>
    </div>
  );
}
