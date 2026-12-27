'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { flags, liveable } from '@/lib/house/checks';
import { n1, partName, useT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import { SOURCE } from '@/lib/rates/central-2026';
import { loadSaved, useStore } from '@/lib/store';
import { Mark } from './Header';
import { stagesFromDates } from './HouseView';
import { Plan2D } from './Plan2D';
import { earlyName, earlyWhy, flagText, lakhs, monthNo } from './studio/words';

/** A paper version for the family, the builder and the professional. */
export function Report() {
  const { t, lang } = useT();
  const { project: p, house, plan, blocked } = useStore();
  const [shots, setShots] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const best = plan?.best;
  useEffect(() => { loadSaved(); setReady(true); }, []);
  useEffect(() => {
    if (!p || !house || !plan) return;
    let gone = false;
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:-2000px;top:0;width:900px;height:620px';
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    document.body.append(el);
    let stop = () => {};
    void import('@/lib/three/scene').then(async ({ HouseScene }) => {
      if (gone) return;
      const s = new HouseScene(el, { quality: 'medium' });
      if (s.weak) s.setQuality('low');
      s.paused = true;
      const stageOf = plan.best?.stageOf ?? stagesFromDates(p);
      const n = Math.max(...Object.values(stageOf)) + 1;
      const out: string[] = [];
      stop = () => s.dispose();
      for (let stage = 0; stage < n && !gone; stage++) {
        s.update({ project: p, building: house.building, stage, stageOf, early: plan.best?.early ?? [], highlight: true, future: true, roof: true, hour: 10, month: 0 });
        // Each picture waits for its own light and furniture.
        await s.settled();
        if (gone) return;
        out.push(s.picture());
        setShots([...out]);
      }
      s.dispose();
      el.remove();
    }).catch(() => el.remove());
    return () => { gone = true; stop(); el.remove(); };
  }, [p, house, plan]);
  if (!ready || (p && house && !plan && !blocked.length)) return <p className="mx-auto max-w-xl grow px-5 py-20 text-soft">{t('loading')}</p>;
  if (!p || !house || !plan) return <div className="mx-auto max-w-xl grow px-5 py-20"><p className="text-lg">{t('plansNone')}</p><Link href="/plan" className="btn btn-main mt-6">{t('navPlan')}</Link></div>;
  const all = flags(p, house.building, best ?? null);
  return (
    <article className="mx-auto w-full max-w-4xl bg-card px-6 py-10 sm:px-12 print:max-w-none print:p-0">
      <div className="no-print mb-8 flex flex-wrap gap-3 border-b border-line pb-6"><button type="button" className="btn btn-main" onClick={() => window.print()}><Printer size={18} aria-hidden /> {t('printPdf')}</button><Link href="/plan" className="btn btn-line">{t('back')}</Link></div>
      <p className="flex items-center gap-3 text-lg font-semibold text-blue"><Mark className="h-10 w-11" /> Niwahana නිවහන</p>
      <h1 className="mt-1 text-4xl">{p.title || t(p.sample ? 'sampleName' : 'unnamed')}</h1>
      <p className="mt-2 text-soft">{new Date().toLocaleDateString(lang === 'en' ? 'en-GB' : `${lang}-LK`, { dateStyle: 'long' })}. {t('landArea', { p: n1((p.plot.w * p.plot.d) / 25.29), m: Math.round(p.plot.w * p.plot.d) })}. {t('people')}: {p.family.people}.</p>
      {best && <p className="mt-5 text-xl">{t('totalCost')}: <strong>{lakhs(t, best.total)}</strong>. {t('reworkInside')}: <strong>{lakhs(t, best.rework)}</strong>. {t('moveInMonth')}: <strong>{t('month', { n: monthNo(best.moveIn) })}</strong>.</p>}
      {!best && <p className="mt-5 text-xl text-clay">{t('noneTitle')}</p>}
      {(best?.stages ?? []).map((s, i) => (
        <section key={i} className="mt-9 break-inside-avoid border-t-2 border-navy pt-4">
          <div className="grid gap-6 sm:grid-cols-[1fr_1.05fr] print:grid-cols-[1fr_1.05fr]">
            <div>
              <h2 className="text-2xl">{t('stageN', { n: i + 1 })}</h2>
              <p className="mt-1 text-lg font-semibold">{lakhs(t, s.cost)}. {t('paidBy', { n: monthNo(s.month) })}.</p>
              <h3 className="mt-3 text-base">{t('newRooms')}</h3>
              <ul className="list-disc pl-5">{s.parts.map((id) => { const r = p.rooms.find((q) => q.id === id); return <li key={id}>{partName(t, p, id)}{r && <span className="text-soft">, {n1(r.w)} x {n1(r.d)} m</span>}</li>; })}</ul>
              {s.early.length > 0 && <><h3 className="mt-3 text-base">{t('prepared')}</h3><ul className="list-disc pl-5">{s.early.map((e) => <li key={e}>{earlyName(t, p, e)}. {earlyWhy(t, e)}</li>)}</ul></>}
              <p className="mt-3 text-[0.9375rem]">{t('checksTitle')}: {liveable(p, house.building, i, best!.stageOf).filter((x) => x.ok).length} / 8</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {shots[i] ? <img src={shots[i]} alt={t('stageN', { n: i + 1 })} className="w-full" /> : <div className="min-h-48 bg-page" />}
          </div>
        </section>
      ))}
      <section className="mt-10 break-before-page">
        <h2 className="text-2xl">{t('view2d')}</h2>
        <div className={`mt-3 grid gap-4 ${p.slab ? 'grid-cols-2' : ''}`}>{([0, 1] as const).filter((f) => f === 0 || p.slab).map((f) => <figure key={f}><div className="h-96"><Plan2D project={p} building={house.building} floor={f} label={t(f ? 'upperFloor' : 'groundFloor')} /></div><figcaption className="text-center text-[0.9375rem]">{t(f ? 'upperFloor' : 'groundFloor')}</figcaption></figure>)}</div>
      </section>
      <section className="mt-10">
        <h2 className="text-2xl">{t('flagsTitle')}</h2>
        <table className="mt-3 w-full"><tbody>{all.map((f, i) => <tr key={i} className="break-inside-avoid border-t border-line align-top"><td className="w-40 py-2 pr-4 font-semibold">{t(`who_${f.who}` as Key)}</td><td className="py-2">{flagText(t, p, f)}</td><td className="w-24 py-2"><span className="block h-6 w-6 border-2 border-soft" aria-hidden /></td></tr>)}</tbody></table>
      </section>
      <p className="mt-8 border-t border-line pt-4 text-[0.9375rem]">{t('estimateNote')} {t('beforeVat')} {SOURCE.name}. {t('rulesNote')}</p>
    </article>
  );
}
