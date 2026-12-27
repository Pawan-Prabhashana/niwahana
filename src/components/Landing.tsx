'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { toProblem } from '@/lib/house/problem';
import { sampleProject } from '@/lib/house/sample';
import { n1, useT } from '@/lib/i18n';
import { search } from '@/lib/planner/engine';
import { DayEvening } from './DayEvening';
import { Hero } from './Hero';
import { Talk } from './Talk';

/** The house at the top is the real sample plan, worked out by the real planner when the page opens. */
export function Landing() {
  const { t } = useT();
  const demo = useMemo(() => {
    const project = sampleProject();
    const house = toProblem(project);
    return { project, building: house.building, best: search(house.problem).best!, none: search(house.problem, { noEarly: true }).best! };
  }, []);
  const { best, none, project } = demo;
  return (
    <>
      <Hero project={project} building={demo.building} best={best} />

      <section className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-5 py-20 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 className="text-3xl sm:text-[2.6rem]">{t('lossTitle')}</h2>
          <p className="mt-5 max-w-[58ch] text-lg">{t('lossText', { a: n1(none.rework), b: n1(best.rework) })}</p>
        </div>
        <figure>
          {[{ k: 'lossAlone' as const, v: none.rework, c: 'bg-clay' }, { k: 'lossTogether' as const, v: best.rework, c: 'bg-blue' }].map((b) => (
            <div key={b.k} className="mt-5 first:mt-0">
              <p className="flex justify-between gap-4 font-semibold"><span>{t(b.k)}</span><span className="num whitespace-nowrap">{t('lakhs', { n: n1(b.v) })}</span></p>
              <div className="mt-1.5 h-12 overflow-hidden rounded-lg bg-line/60"><div className={`h-full rounded-lg ${b.c}`} style={{ width: `${(b.v / none.rework) * 100}%` }} /></div>
            </div>
          ))}
          <figcaption className="hint mt-4">{t('rework')}. {t('lossNote')}</figcaption>
        </figure>
      </section>

      <section className="bg-card">
        <div className="mx-auto grid w-full max-w-[1400px] items-center gap-x-14 gap-y-8 px-5 py-20 lg:grid-cols-[1fr_22rem] lg:px-10">
          <DayEvening />
          <div className="max-lg:order-first">
            <h2 className="text-3xl sm:text-[2.6rem]">{t('insideTitle')}</h2>
            <p className="mt-4 text-lg">{t('insideText')}</p>
            <Link href="/plan?start=sample" className="btn btn-main mt-6">{t('insideTry')} <ArrowRight size={18} aria-hidden /></Link>
          </div>
        </div>
      </section>

      <Talk />

      <section className="border-t border-line"><div className="mx-auto w-full max-w-[1400px] px-5 py-20 lg:px-10">
        <h2 className="text-3xl sm:text-4xl">{t('navHow')}</h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {([['how1', 'how1Text'], ['how2', 'how2Text'], ['how3', 'how3Text'], ['how4', 'how4Text']] as const).map(([h, p], i) => (
            <li key={h} className="card flex flex-col overflow-hidden">
              <div className="relative aspect-[16/10] overflow-hidden bg-sky">
                {i === 0 && <p className="absolute inset-x-5 top-5 rounded-2xl bg-white p-4 pb-16 text-[0.9375rem] leading-relaxed shadow-md [mask-image:linear-gradient(#000_55%,transparent_92%)]">{t('storyPlaceholder')}</p>}
                {i === 3 && <div className="absolute inset-0 flex flex-col justify-center gap-2.5 bg-navy p-5"><p className="ml-6 rounded-2xl rounded-br-sm bg-sun px-4 py-2.5 font-semibold text-ink">{t('whatIfExample')}</p><p className="mr-6 w-fit rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 font-semibold text-ink">{t('fixMoney', { n: '7.2' })}</p></div>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {(i === 1 || i === 2) && <img src={i === 1 ? '/looks/stages.webp' : '/looks/bedroom.webp'} width={1000} height={625} alt="" loading="lazy" className="h-full w-full object-cover" />}
              </div>
              <div className="p-5"><h3 className="text-xl">{t(h)}</h3><p className="mt-1.5 text-soft">{t(p)}</p></div>
            </li>
          ))}
        </ol>
      </div></section>

      <section className="border-y border-line bg-card"><div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/photo-to-house.jpg" width={1200} height={600} alt="" className="w-full rounded-2xl" loading="lazy" />
        <div>
          <h2 className="text-3xl sm:text-4xl">{t('photoTitle')}</h2>
          <p className="mt-4 text-lg">{t('photoText')}</p>
          <Link href="/plan?start=photo" className="btn btn-main mt-6">{t('photoTry')} <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </div></section>

      <section className="bg-sand"><div className="mx-auto max-w-6xl px-5 py-14"><h2 className="text-2xl sm:text-3xl">{t('honestTitle')}</h2><p className="mt-3 max-w-[70ch] text-lg">{t('honestText')}</p></div></section>
      <section className="relative isolate overflow-hidden bg-deep text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/looks/lane.webp" width={1600} height={700} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-55" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-deep via-deep/40 to-deep/30" />
        <div className="mx-auto max-w-6xl px-5 pb-10 pt-32 sm:pt-44"><h2 className="max-w-[18ch] text-4xl sm:text-5xl">{t('endTitle')}</h2><Link href="/plan" className="btn btn-sun mt-7 !min-h-13 !px-6 text-lg">{t('heroStart')} <ArrowRight size={20} aria-hidden /></Link>
          <p className="mt-20 border-t border-white/20 pt-6 text-[0.9375rem] text-white/80">{t('footer')}</p></div>
      </section>
    </>
  );
}
