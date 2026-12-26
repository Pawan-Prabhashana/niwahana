'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { toProblem } from '@/lib/house/problem';
import { sampleProject } from '@/lib/house/sample';
import { n1, partName, useT } from '@/lib/i18n';
import { search } from '@/lib/planner/engine';
import { HouseView } from './HouseView';

/** The house at the top is the real sample plan, worked out by the real planner when the page opens. */
export function Landing() {
  const { t } = useT();
  const demo = useMemo(() => {
    const project = sampleProject();
    const house = toProblem(project);
    return { project, building: house.building, best: search(house.problem).best!, none: search(house.problem, { noEarly: true }).best! };
  }, []);
  const [stage, setStage] = useState(2);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const i = setInterval(() => setStage((s) => (s + 1) % 3), 4200);
    return () => clearInterval(i);
  }, [held]);
  const { best, none, project } = demo;
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto grid max-w-[1500px] items-center gap-x-6 px-5 pb-8 pt-10 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)] lg:py-8">
          <div className="lg:pl-6">
            <h1 className="max-w-[15ch] text-[clamp(2.4rem,5.2vw,4.4rem)] leading-[1.02] [&:lang(si)]:text-[clamp(1.9rem,3.6vw,3rem)] [&:lang(ta)]:text-[clamp(1.8rem,3.2vw,2.7rem)] [:lang(si)_&]:max-w-none [:lang(si)_&]:text-[clamp(1.9rem,3.6vw,3rem)] [:lang(si)_&]:leading-[1.35] [:lang(ta)_&]:max-w-none [:lang(ta)_&]:text-[clamp(1.7rem,3.1vw,2.6rem)] [:lang(ta)_&]:leading-[1.4]">{t('heroTitle')}</h1>
            <p className="mt-6 max-w-[52ch] text-lg text-white/85">{t('heroText')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/plan" className="btn btn-sun !min-h-13 !px-6 text-lg">{t('heroStart')} <ArrowRight size={20} aria-hidden /></Link>
              <Link href="/plan?start=sample" className="btn !min-h-13 border-white/60 !px-6 text-lg text-white hover:bg-white/10">{t('heroSample')}</Link>
            </div>
          </div>
          <div className="mt-8 lg:mt-0" onPointerDown={() => setHeld(true)}>
            <div className="house-hero relative h-[min(56vh,32rem)] lg:h-[min(72vh,44rem)]"><HouseView plain project={project} building={demo.building} stage={stage} stageOf={best.stageOf} early={best.early} label={t('stageN', { n: stage + 1 })} /></div>
            <div className="mx-auto grid max-w-xl grid-cols-3 items-start gap-2">
              {best.stages.map((s, i) => (
                <button key={i} type="button" aria-pressed={stage === i} onClick={() => { setHeld(true); setStage(i); }} className="border-t-4 border-white/30 px-1 pt-2 text-left text-white/75 hover:text-white aria-pressed:border-sun aria-pressed:text-white">
                  <span className="block font-display font-bold">{t('stageN', { n: i + 1 })}</span>
                  <span className="num block text-[0.9375rem]">{t('lakhs', { n: n1(s.cost) })}</span>
                  <span className="hidden text-[0.875rem] leading-snug sm:block">{s.parts.slice(0, 2).map((id) => partName(t, project, id)).join(', ')}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-5 py-20 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 className="text-3xl sm:text-[2.6rem]">{t('lossTitle')}</h2>
          <p className="mt-5 max-w-[58ch] text-lg">{t('lossText', { a: n1(none.rework), b: n1(best.rework) })}</p>
        </div>
        <figure>
          {[{ k: 'lossAlone' as const, v: none.rework, c: 'bg-clay' }, { k: 'lossTogether' as const, v: best.rework, c: 'bg-blue' }].map((b) => (
            <div key={b.k} className="mt-5 first:mt-0">
              <p className="flex justify-between gap-4 font-semibold"><span>{t(b.k)}</span><span className="num whitespace-nowrap">{t('lakhs', { n: n1(b.v) })}</span></p>
              <div className="mt-1.5 h-12 bg-line/60"><div className={`h-full ${b.c}`} style={{ width: `${(b.v / none.rework) * 100}%` }} /></div>
            </div>
          ))}
          <figcaption className="hint mt-4">{t('rework')}. {t('lossNote')}</figcaption>
        </figure>
      </section>

      <section className="border-y border-line bg-card">
        <ol className="mx-auto grid max-w-6xl px-5 md:grid-cols-2">
          {([['how1', 'how1Text'], ['how2', 'how2Text'], ['how3', 'how3Text'], ['how4', 'how4Text']] as const).map(([h, p], i) => (
            <li key={h} className={`py-10 md:px-8 ${i ? 'border-t border-line' : ''} ${i === 1 ? 'md:border-t-0' : ''} ${i % 2 ? 'md:border-l md:pr-0' : 'md:pl-0'}`}>
              <h3 className="text-2xl">{t(h)}</h3>
              <p className="mt-2 max-w-[48ch]">{t(p)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/photo-to-house.jpg" width={1200} height={600} alt="" className="w-full" loading="lazy" />
        <div>
          <h2 className="text-3xl sm:text-4xl">{t('photoTitle')}</h2>
          <p className="mt-4 text-lg">{t('photoText')}</p>
          <Link href="/plan?start=photo" className="btn btn-main mt-6">{t('photoTry')} <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </section>

      <section className="bg-sand"><div className="mx-auto max-w-6xl px-5 py-14"><h2 className="text-2xl sm:text-3xl">{t('honestTitle')}</h2><p className="mt-3 max-w-[70ch] text-lg">{t('honestText')}</p></div></section>
      <section className="bg-navy text-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-16"><h2 className="text-3xl sm:text-4xl">{t('endTitle')}</h2><Link href="/plan" className="btn btn-sun !min-h-13 !px-6 text-lg">{t('heroStart')} <ArrowRight size={20} aria-hidden /></Link></div>
        <p className="mx-auto max-w-6xl border-t border-white/20 px-5 py-6 text-[0.9375rem] text-white/80">{t('footer')}</p></section>
    </>
  );
}
