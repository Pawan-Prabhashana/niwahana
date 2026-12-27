'use client';
import { useMemo, useState } from 'react';
import { CheckCircle2, CircleAlert, Download } from 'lucide-react';
import type { Building } from '@/lib/house/geometry';
import { applyChanges } from '@/lib/house/changes';
import { base, MARKUP } from '@/lib/house/costs';
import { flags, liveable } from '@/lib/house/checks';
import type { HouseProblem } from '@/lib/house/problem';
import { type Project, SLAB_ID } from '@/lib/house/types';
import { n1, partName, useT, whole } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import { familiarity, sizeRank } from '@/lib/ml/arrangement';
import { REAL_HOMES } from '@/lib/ml/facts';
import type { PriceMix } from '@/lib/planner/engine';
import { RATES, SOURCE } from '@/lib/rates/central-2026';
import { type PlanState, useStore } from '@/lib/store';
import { stagesFromDates } from '../HouseView';
import { officialSheet } from './LeftPanels';
import { earlyName, earlyWhy, flagText, lakhs, monthNo } from './words';

interface View {
  project: Project;
  house: HouseProblem;
  plan: PlanState;
  mix: PriceMix | null;
  stage: number;
  onStage: (n: number) => void;
  /** Shared pages cannot change anything. */
  locked?: boolean;
  /** Hide money that belongs to the family, not the house. */
  hideMoney?: boolean;
}

export function StagesPanel({ project: p, house, plan, mix, stage, onStage, locked, hideMoney }: View) {
  const { t } = useT();
  const edit = useStore((s) => s.edit);
  const { best, noEarly, atOnce, fixes, stats } = plan;
  if (!best)
    return (
      <div className="p-5">
        <h2 className="text-2xl text-clay">{t('noneTitle')}</h2>
        {fixes && (fixes.money ?? fixes.months ?? fixes.monthly) !== null ? (
          <>
            <p className="mt-2 text-lg">{t('noneText')}</p>
            <ul className="mt-4 space-y-3">
              {fixes.money !== null && <Fix title={t('fixMoney', { n: n1(fixes.money) })} text={t('fixMoneyText', { m: p.family.moveIn })} go={locked ? undefined : () => edit((q) => applyChanges(q, [{ type: 'money', field: 'savings', op: 'add', value: fixes.money! }]))} />}
              {fixes.months !== null && <Fix title={t('fixWait', { n: fixes.months })} text={t('fixWaitText', { m: p.family.moveIn + fixes.months })} go={locked ? undefined : () => edit((q) => applyChanges(q, [{ type: 'moveIn', op: 'add', value: fixes.months! }]))} />}
              {fixes.monthly !== null && <Fix title={t('fixMonthly', { n: whole(fixes.monthly * 1e5) })} text={t('fixMonthlyText')} go={locked ? undefined : () => edit((q) => applyChanges(q, [{ type: 'money', field: 'monthly', op: 'add', value: fixes.monthly! }]))} />}
            </ul>
          </>
        ) : <p className="mt-2 text-lg">{t('fixNone')}</p>}
        <p className="hint mt-5">{t('estimateNote')}</p>
      </div>
    );
  const range = best.stages.map((s) => s.parts.reduce((a, id) => [a[0] + (house.ranges[id]?.low ?? 0), a[1] + (house.ranges[id]?.high ?? 0), a[2] + (house.ranges[id]?.mid ?? 0)], [0, 0, 0]));
  const saved = noEarly ? noEarly.total - best.total : 0;
  return (
    <div className="p-5">
      <h2 className="text-xl">{t('bestTitle')}</h2>
      <p className="num mt-1 font-display text-4xl font-bold tracking-tight">{lakhs(t, best.total)}</p>
      {!hideMoney && <p className="mt-1 text-soft">{t('moveInMonth')}: <strong className="text-ink">{t('month', { n: monthNo(best.moveIn) })}</strong>. {t('finishMonth')}: <strong className="text-ink">{t('month', { n: monthNo(best.finish) })}</strong>.</p>}
      <ol className="mt-5 space-y-3">
        {best.stages.map((s, i) => (
          <li key={i}>
            <button type="button" onClick={() => onStage(i)} aria-pressed={stage === i} className="w-full rounded-xl border-2 border-line bg-card p-4 text-left transition-colors hover:border-blue aria-pressed:border-blue aria-pressed:bg-[#f4f8fe] aria-pressed:shadow-[0_6px_20px_-10px_#004aad80]">
              <span className="flex items-baseline justify-between gap-3"><span className="font-display text-lg font-bold">{t('stageN', { n: i + 1 })}</span><span className="num font-semibold">{lakhs(t, s.cost)}</span></span>
              <span className="mt-1 block">{s.parts.map((id) => partName(t, p, id)).join(', ')}</span>
              <span className="num mt-1.5 block text-[0.9375rem] text-soft">{!hideMoney && `${t('paidBy', { n: monthNo(s.month) })}. `}{t('costRange')}: {t('lakhsRange', { a: n1(s.cost - range[i][2] + range[i][0]), b: n1(s.cost - range[i][2] + range[i][1]) })}.</span>
              {s.early.length > 0 && (
                <span className="mt-3 block border-l-4 border-sun pl-3">
                  <span className="block text-[0.9375rem] font-semibold">{t('prepared')}</span>
                  {s.early.map((id) => <span key={id} className="block text-[0.9375rem]">{earlyName(t, p, id)}. <span className="text-soft">{earlyWhy(t, id)}</span></span>)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-6 overflow-x-auto"><table className="num w-full text-[0.9375rem] max-[25rem]:text-[0.8125rem]">
        <thead><tr className="text-left text-soft"><th className="py-1.5 font-semibold"><span className="sr-only">{t('tabStages')}</span></th><th className="px-2 text-right font-semibold">{t('totalCost')}</th><th className="text-right font-semibold">{t('reworkInside')}</th></tr></thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-line [&_td]:py-2.5 [&_td:nth-child(n+2)]:whitespace-nowrap [&_td:nth-child(n+2)]:text-right">
          {noEarly && <tr><td>{t('compareNone')}</td><td className="px-2">{lakhs(t, noEarly.total)}</td><td>{lakhs(t, noEarly.rework)}</td></tr>}
          <tr className="bg-sand font-semibold"><td className="rounded-l-lg pl-2">{t('compareBest')}</td><td className="px-2">{lakhs(t, best.total)}</td><td className="rounded-r-lg pr-2">{lakhs(t, best.rework)}</td></tr>
          {best.stages.length > 1 && Number.isFinite(atOnce.total) && <tr><td>{t('compareOnce')}{!hideMoney && <span className="block text-soft">{t('compareOnceNote', { n: monthNo(atOnce.moveIn) })}</span>}</td><td className="px-2">{lakhs(t, atOnce.total)}</td><td>{lakhs(t, atOnce.rework)}</td></tr>}
        </tbody>
      </table></div>
      <p className="mt-3 font-semibold">{saved > 0.05 ? t('saves', { n: n1(saved) }) : t('noSaving')}</p>
      {best.rentPaid > 0.05 && !hideMoney && <p className="hint mt-1">{t('rentInside', { n: n1(best.rentPaid) })}</p>}
      {!locked && <section className="mt-7 border-t border-line pt-5">
        <h3 className="text-lg">{t('mixTitle')}</h3>
        {mix ? (
          <>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-line" aria-hidden><div className="bg-blue" style={{ width: `${(mix.earlyWins / Math.max(1, mix.fits)) * 100}%` }} /></div>
            <p className="num mt-2">{t(best.early.length ? 'mixText' : 'mixNoEarly', { n: whole(mix.mixes), a: whole(mix.earlyWins), b: whole(mix.fits) })}</p>
            <p className="num mt-2">{t('mixRange', { a: n1(mix.range[0]), b: n1(mix.range[2]) })} {t('mixSame', { a: whole(mix.samePlan), b: whole(mix.fits) })}</p>
          </>
        ) : <p className="mt-2 text-soft">{t('mixWait')}</p>}
      </section>}
      {!hideMoney && <Why project={p} plan={plan} house={house} />}
      <p className="hint num mt-6 border-t border-line pt-4">{t('searched', { n: whole(stats.considered), ms: Math.max(1, Math.round(stats.milliseconds)) })} {t('estimateNote')}</p>
    </div>
  );
}

function Fix({ title, text, go }: { title: string; text: string; go?: () => void }) {
  const { t } = useT();
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-card p-4">
      <span><span className="num block font-display text-xl font-bold">{title}</span><span>{text}</span></span>
      {go && <button type="button" className="btn btn-main shrink-0" onClick={go}>{t('useThis')}</button>}
    </li>
  );
}

function Why({ project: p, plan, house }: { project: Project; plan: PlanState; house: HouseProblem }) {
  const { t } = useT();
  const best = plan.best!;
  const list = house.problem.early.filter((e) => best.early.includes(e.id));
  const due = (id: string) => (id === SLAB_ID ? p.slab!.due : p.rooms.find((r) => r.id === id)!.due);
  return (
    <section className="mt-7 border-t border-line pt-5">
      <h3 className="text-lg">{t('whyTitle')}</h3>
      <ul className="mt-2 space-y-2.5">
        <li>{t('whyMove', { n: monthNo(best.moveIn) })}</li>
        {best.stages.length === 1 && <li>{t('whyNoStage')}</li>}
        {best.stages.length > 1 && best.rentPaid > 0.05 && <li>{t('whyWait')}</li>}
        {list.length > 0 && <li>{t('whyEarly', { a: n1(list.reduce((a, e) => a + e.now, 0)), b: n1(list.reduce((a, e) => a + e.later, 0)) })}</li>}
        {best.stages.slice(1).flatMap((s, i) => s.parts.slice(0, 2).map((id) => <li key={id}>{t('whyOrder', { room: partName(t, p, id), n: i + 2, m: monthNo(s.month), d: due(id) })}</li>))}
      </ul>
    </section>
  );
}

export function AskBox({ facts }: { facts: string }) {
  const { t, lang } = useT();
  const [q, setQ] = useState('');
  const [a, setA] = useState<{ text: string; state: 'ok' | 'off' | 'bad' } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (document.documentElement.dataset.ai !== 'on') return setA({ text: t('askOff'), state: 'off' });
    setBusy(true);
    setA(null);
    try {
      const res = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'ask', text: q, lang, facts }) });
      if (res.status === 503) setA({ text: t('askOff'), state: 'off' });
      else if (!res.ok) setA({ text: t('askFail'), state: 'bad' });
      else setA({ text: ((await res.json()) as { answer: string }).answer, state: 'ok' });
    } catch {
      setA({ text: t('askFail'), state: 'bad' });
    }
    setBusy(false);
  };
  return (
    <form className="mt-7 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); if (q.trim()) void go(); }}>
      <label className="font-display text-lg font-bold" htmlFor="ask">{t('askTitle')}</label>
      <textarea id="ask" className="field mt-2 min-h-20" maxLength={600} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('askPlaceholder')} />
      <button type="submit" className="btn btn-main mt-2" disabled={busy || !q.trim()}>{t(busy ? 'loading' : 'askGo')}</button>
      <div aria-live="polite">{a && <div className="mt-3 rounded-r-lg border-l-4 border-blue bg-page p-3"><p className="whitespace-pre-line">{a.text}</p>{a.state === 'ok' && <p className="hint mt-2">{t('askNote')}</p>}</div>}</div>
    </form>
  );
}

export function ChecksPanel({ project: p, house, plan, stage, locked }: View) {
  const { t } = useT();
  const b: Building = house.building;
  const stageOf = plan.best?.stageOf ?? stagesFromDates(p);
  const list = liveable(p, b, stage, stageOf);
  const all = useMemo(() => flags(p, b, plan.best), [p, b, plan.best]);
  const familiar = useMemo(() => familiarity(p, b), [p, b]);
  const odd = p.rooms.map((r) => ({ id: r.id, rank: sizeRank(p, r.id) })).filter((x) => x.rank !== null && (x.rank >= 90 || x.rank <= 10)).slice(0, 3);
  const ok = list.every((x) => x.ok);
  const facts = useMemo(() => {
    const best = plan.best;
    return [
      `Rooms: ${p.rooms.map((r) => `${partName(t, p, r.id)} ${r.w} x ${r.d} m${r.floor ? ' upstairs' : ''}${r.built ? ' (already built)' : ''}`).join('; ')}.`,
      best ? `Plan: ${best.stages.map((s, i) => `stage ${i + 1} costs Rs. ${n1(s.cost)} lakhs, paid for by month ${monthNo(s.month)}, builds ${s.parts.map((id) => partName(t, p, id)).join(', ')}${s.early.length ? `, prepares early: ${s.early.map((e) => earlyName(t, p, e)).join(', ')}` : ''}`).join('; ')}. Total Rs. ${n1(best.total)} lakhs including Rs. ${n1(best.rework)} lakhs of rework.` : 'No plan meets the dates yet.',
      `Points for professionals: ${all.map((f) => flagText(t, p, f)).join(' ')}`,
      `Prices are planning estimates from the ${SOURCE.name}${p.sample ? ', but this sample family uses test prices' : ''}. VAT is not included.`,
    ].join('\n').slice(0, 6000);
  }, [p, plan.best, all, t]);
  return (
    <div className="p-5">
      <h2 className="text-xl">{t('checksTitle')}</h2>
      <p className={`mt-2 font-semibold ${ok ? 'text-leaf' : 'text-clay'}`}>{t(ok ? 'checksOk' : 'checksNot', { n: stage + 1 })}</p>
      <ul className="rows mt-2 border-y border-line">
        {list.map((x) => (
          <li key={x.id} className="flex items-start gap-2.5 py-2">
            {x.ok ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-leaf" aria-hidden /> : <CircleAlert size={20} className="mt-0.5 shrink-0 text-clay" aria-hidden />}
            <span>{t(`c_${x.id}` as Key, { have: x.have ?? '', need: x.need ?? '' })}{!x.ok && <span className="sr-only"> ({t('checksNot', { n: stage + 1 })})</span>}</span>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-xl">{t('flagsTitle')}</h2>
      <ul className="mt-2 space-y-3">
        {all.map((f, i) => (
          <li key={i} className={`border-l-4 pl-3 ${f.level === 'fix' ? 'border-clay' : 'border-sun'}`}>
            <span className="text-[0.9375rem] font-semibold text-soft">{f.level === 'fix' ? t('flagsFix') : t(`who_${f.who}` as Key)}</span>
            <span className="block">{flagText(t, p, f)}</span>
          </li>
        ))}
      </ul>
      <p className="hint mt-4">{t('rulesNote')}</p>
      {familiar !== null && (
        <section className="mt-8 border-t border-line pt-5">
          <h2 className="text-xl">{t('realTitle')}</h2>
          <div className="relative mt-4 h-2 rounded-full bg-line" aria-hidden><span className="absolute -top-1.5 h-5 w-1.5 rounded-full bg-blue" style={{ left: `calc(${familiar}% - 3px)` }} /></div>
          <p className="mt-3">{t('realText', { n: whole(REAL_HOMES), p: familiar })}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{odd.map((x) => <li key={x.id}>{t(x.rank! >= 90 ? 'realBig' : 'realSmall', { room: partName(t, p, x.id), p: x.rank! >= 90 ? x.rank! : 100 - x.rank! })}</li>)}</ul>
          <p className="hint mt-2">{t('realNote')}</p>
        </section>
      )}
      {!locked && <AskBox facts={facts} />}
      <p className="hint mt-6 border-t border-line pt-4">{t('estimateNote')}</p>
    </div>
  );
}

export function CostsPanel({ project: p }: { project: Project }) {
  const { t } = useT();
  const sheet = useMemo(() => officialSheet(p), [p]);
  const [open, setOpen] = useState<string | null>(null);
  const ids = [...p.rooms.filter((r) => !r.built).map((r) => r.id), ...(p.slab && !p.slab.built ? [SLAB_ID] : [])];
  const total = ids.reduce((a, id) => a + sheet.cost[id].mid, 0);
  const sqft = p.rooms.filter((r) => !r.built).reduce((a, r) => a + r.w * r.d, 0) * 10.764;
  const csv = () => {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [[t('rooms'), t('code'), t('item'), t('qty'), '', t('rate'), t('amount')]];
    for (const id of ids) for (const l of sheet.parts[id]) rows.push([partName(t, p, id), RATES[l.key].code, RATES[l.key].text, l.qty.toFixed(2), RATES[l.key].unit, String(RATES[l.key].rate), Math.round(l.qty * RATES[l.key].rate).toString()]);
    rows.push([], [SOURCE.name], [t('beforeVat')]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = 'niwahana-costs.csv';
    a.click();
  };
  return (
    <div className="p-5">
      <h2 className="text-xl">{t('costsTitle')}</h2>
      <p className="mt-2">{t('costsText')} <a className="text-blue underline underline-offset-4" href={SOURCE.url} target="_blank" rel="noreferrer">cs.cp.gov.lk</a></p>
      {p.sample && <p className="mt-3 rounded-r-lg border-l-4 border-sun bg-page p-3">{t('costsSample')}</p>}
      <p className="num mt-4 font-display text-3xl font-bold">{lakhs(t, total)}</p>
      <p className="num text-soft">{t('perSqft', { n: whole((total * 1e5) / Math.max(1, sqft)) })}</p>
      <ul className="rows mt-4 border-y border-line">
        {ids.map((id) => {
          const c = sheet.cost[id];
          const raw = base(sheet.parts[id]);
          return (
            <li key={id}>
              <button type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)} className="w-full py-3 text-left hover:text-blue">
                <span className="flex justify-between gap-3"><span className="font-semibold">{partName(t, p, id)}</span><span className="num">{lakhs(t, c.mid)}</span></span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden><span className="block h-full bg-blue" style={{ width: `${(c.mid / Math.max(...ids.map((q) => sheet.cost[q].mid))) * 100}%` }} /></span>
              </button>
              {open === id && (
                <div className="overflow-x-auto pb-4">
                  <table className="num w-full text-[0.875rem]">
                    <thead><tr className="text-left text-soft"><th className="py-1 pr-2 font-semibold">{t('item')}</th><th className="px-2 text-right font-semibold">{t('qty')}</th><th className="text-right font-semibold">Rs.</th></tr></thead>
                    <tbody>{[...sheet.parts[id]].sort((a, b) => b.qty * RATES[b.key].rate - a.qty * RATES[a.key].rate).map((l, i) => { const r = RATES[l.key]; return <tr key={i} className="border-t border-line align-top"><td className="py-1.5 pr-2">{r.text} <span className="text-soft">{r.code === 'OWN' ? `(${t('ownPrice')})` : r.code}</span></td><td className="whitespace-nowrap px-2 py-1.5 text-right">{n1(l.qty)} {r.unit === 'm2' ? 'm²' : r.unit === 'm3' ? 'm³' : r.unit}</td><td className="py-1.5 text-right">{whole(l.qty * r.rate)}</td></tr>; })}</tbody>
                    <tfoot><tr className="border-t-2 border-ink font-semibold"><td className="py-1.5">+ {Math.round((MARKUP.mid - 1) * 100)}%</td><td /><td className="text-right">{whole(raw * MARKUP.mid)}</td></tr></tfoot>
                  </table>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-line mt-4" onClick={csv}><Download size={18} aria-hidden /> {t('downloadCsv')}</button>
      <p className="hint mt-3">{t('beforeVat')}</p>
    </div>
  );
}
