'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';

const LOOKS = ['none', 'heritage', 'coast', 'garden', 'modern', 'sunny'] as const;

/** Shows what the assistant does: a few real sentences with their real answers, and the same house in every style. */
export function Talk() {
  const { t } = useT();
  const [look, setLook] = useState(1);
  const [lines, setLines] = useState(3);
  const box = useRef<HTMLUListElement>(null);
  // The conversation plays once when it comes into view.
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timers: number[] = [];
    const watch = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      watch.disconnect();
      setLines(0);
      timers = [1, 2, 3].map((n) => window.setTimeout(() => setLines(n), n * 900 - 500));
    }, { threshold: 0.4 });
    watch.observe(el);
    return () => { watch.disconnect(); timers.forEach(clearTimeout); };
  }, []);
  return (
    <section className="mx-auto grid w-full max-w-[1400px] items-center gap-x-14 gap-y-10 px-5 py-20 lg:grid-cols-[24rem_minmax(0,1fr)] lg:px-10">
      <div>
        <h2 className="text-3xl sm:text-[2.6rem]">{t('talkTitle')}</h2>
        <p className="mt-4 text-lg">{t('talkText')}</p>
        <ul ref={box} className="mt-7 min-h-72 space-y-3">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className={`space-y-1.5 transition-all duration-500 ${lines >= n ? '' : 'translate-y-3 opacity-0'}`}>
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-sun px-4 py-2.5 font-semibold">{t(`talk${n}` as Key)}</p>
              <p className="flex w-fit max-w-[90%] items-start gap-2 rounded-2xl rounded-bl-sm bg-navy px-4 py-2.5 text-white"><Sparkles size={17} className="mt-1 shrink-0 text-sun" aria-hidden /> {t(`talk${n}a` as Key)}</p>
            </li>
          ))}
        </ul>
        <Link href="/plan?start=sample" className="btn btn-main mt-4">{t('heroSample')} <ArrowRight size={18} aria-hidden /></Link>
      </div>
      <figure className="max-lg:order-first">
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-sky shadow-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {LOOKS.map((l, i) => <img key={l} src={`/looks/style-${l}.webp`} width={1440} height={900} alt="" loading="lazy" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${i === look ? 'opacity-100' : 'opacity-0'}`} />)}
        </div>
        <figcaption className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t('styleTitle')}>
          {LOOKS.map((l, i) => <button key={l} type="button" aria-pressed={i === look} onClick={() => setLook(i)} className="btn btn-line !min-h-10 !rounded-full !px-4 aria-pressed:!bg-blue aria-pressed:!text-white">{t(`preset_${l}`)}</button>)}
        </figcaption>
      </figure>
    </section>
  );
}
