'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import type { HouseScene } from '@/lib/three/scene';
import type { Building } from '@/lib/house/geometry';
import type { Project } from '@/lib/house/types';
import { n1, partName, useT } from '@/lib/i18n';
import type { PlanResult } from '@/lib/planner/engine';

const DAY = 9.5;
const EVENING = 18.5;

/**
 * The top of the front page. A picture of each stage shows at once. On computers that can draw it well,
 * the real 3D house then takes its place and slowly turns.
 */
export function Hero({ project, building, best }: { project: Project; building: Building; best: PlanResult }) {
  const { t } = useT();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<HouseScene | null>(null);
  const [stage, setStage] = useState(0);
  const [evening, setEvening] = useState(false);
  const [held, setHeld] = useState(false);
  const [live, setLive] = useState(false);
  const count = best.stages.length;
  const now = useRef({ stage, evening });
  now.current = { stage, evening };

  useEffect(() => {
    if (held || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const i = setInterval(() => setStage((s) => (s + 1) % count), 5200);
    return () => clearInterval(i);
  }, [held, count]);

  const state = () => ({ project, building, stage: now.current.stage, stageOf: best.stageOf, early: best.early, highlight: true, future: true, roof: true, hour: now.current.evening ? EVENING : DAY, month: 0, around: true });
  useEffect(() => {
    const el = host.current;
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!el || saver || !matchMedia('(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches || (navigator.hardwareConcurrency ?? 8) < 4) return;
    let gone = false;
    let watch: IntersectionObserver | null = null;
    const start = async () => {
      const { HouseScene } = await import('@/lib/three/scene');
      if (gone) return;
      const s = new HouseScene(el, { turning: true, shift: 0.2 });
      if (s.weak) return s.dispose();
      scene.current = s;
      watch = new IntersectionObserver(([e]) => (s.paused = !e.isIntersecting));
      watch.observe(el);
      s.onReady = () => !gone && setLive(true);
      s.update(state());
    };
    // The page itself comes first.
    const wait = window.setTimeout(() => void start().catch(() => {}), 600);
    return () => {
      gone = true;
      clearTimeout(wait);
      watch?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
    // The scene is made once. Later changes go through update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    scene.current?.update(state());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, evening]);

  return (
    <section className="relative isolate overflow-hidden bg-deep text-white lg:min-h-[min(calc(100dvh-4rem),62rem)]" onPointerDown={() => setHeld(true)}>
      <div className="relative h-[42vh] min-h-64 lg:absolute lg:inset-0 lg:h-auto">
        {Array.from({ length: count }, (_, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${i}${evening}`} src={`/looks/hero-${i + 1}-${evening ? 'evening' : 'day'}.webp`} width={1600} height={900} alt="" fetchPriority={i ? 'low' : 'high'} className={`absolute inset-0 h-full w-full object-cover object-[72%_50%] transition-opacity duration-700 ${i === stage ? 'opacity-100' : 'opacity-0'}`} />
        ))}
        <div ref={host} role="img" aria-label={t('stageN', { n: stage + 1 })} className={`absolute inset-0 transition-opacity duration-1000 ${live ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-deep via-deep/0 to-deep/0 lg:bg-[linear-gradient(90deg,#0f2b50_0%,#0f2b50f2_26%,#0f2b5099_44%,#0f2b5000_62%)]" />
        <button type="button" aria-pressed={evening} onClick={() => setEvening(!evening)} className="absolute right-4 top-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-deep/70 px-4 font-semibold backdrop-blur-md transition-colors hover:bg-deep lg:right-6 lg:top-6">
          {evening ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />} {t(evening ? 'morning' : 'evening')}
        </button>
      </div>
      <div className="pointer-events-none relative mx-auto flex max-w-[1600px] flex-col justify-between gap-10 px-5 pb-8 pt-6 lg:min-h-[min(calc(100dvh-4rem),62rem)] lg:px-12 lg:pb-9 lg:pt-16">
        <div className="pointer-events-auto max-w-[36rem] lg:my-auto">
          <h1 className="text-[clamp(2.3rem,4.6vw,4.2rem)] leading-[1.03] [:lang(si)_&]:text-[clamp(1.8rem,3vw,2.8rem)] [:lang(si)_&]:leading-[1.35] [:lang(ta)_&]:text-[clamp(1.7rem,2.7vw,2.5rem)] [:lang(ta)_&]:leading-[1.4]">{t('heroTitle')}</h1>
          <p className="mt-5 max-w-[46ch] text-lg text-white/85">{t('heroText')}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/plan" className="btn btn-sun !min-h-13 !px-6 text-lg">{t('heroStart')} <ArrowRight size={20} aria-hidden /></Link>
            <Link href="/plan?start=sample" className="btn !min-h-13 border-white/50 !px-6 text-lg text-white backdrop-blur-sm hover:bg-white/15">{t('heroSample')}</Link>
          </div>
        </div>
        <div className="pointer-events-auto grid gap-2 sm:auto-cols-fr sm:grid-flow-col lg:max-w-[56rem]">
          {best.stages.map((s, i) => (
            <button key={i} type="button" aria-pressed={stage === i} onClick={() => { setHeld(true); setStage(i); }} className="group rounded-xl border border-white/20 bg-deep/60 px-4 py-3 text-left text-white/80 backdrop-blur-md transition-colors hover:bg-deep/85 hover:text-white aria-pressed:border-sun aria-pressed:bg-deep/90 aria-pressed:text-white">
              <span className="flex items-baseline justify-between gap-2"><span className="font-display text-lg font-bold">{t('stageN', { n: i + 1 })}</span><span className="num text-[0.9375rem]">{t('lakhs', { n: n1(s.cost) })}</span></span>
              <span className="mt-0.5 block text-[0.875rem] leading-snug text-white/70 max-sm:hidden">{s.parts.map((id) => partName(t, project, id)).join(', ')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
