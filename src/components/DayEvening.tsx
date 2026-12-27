'use client';
import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useT } from '@/lib/i18n';

/** The same room in the morning and in the evening, with a line to drag between them. */
export function DayEvening() {
  const { t } = useT();
  const [at, setAt] = useState(55);
  return (
    <div className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-deep shadow-xl sm:aspect-[16/9]">
      {/* eslint-disable @next/next/no-img-element */}
      <img src="/looks/living-evening.webp" width={1600} height={900} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      <img src="/looks/living-day.webp" width={1600} height={900} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[0.9375rem] font-semibold text-ink transition-opacity" style={{ opacity: at > 22 ? 1 : 0 }}><Sun size={16} aria-hidden /> {t('morning')}</span>
      <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-deep/85 px-3 py-1.5 text-[0.9375rem] font-semibold text-white transition-opacity" style={{ opacity: at < 78 ? 1 : 0 }}><Moon size={16} aria-hidden /> {t('evening')}</span>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow-[0_0_12px_#0006] group-focus-within:bg-sun" style={{ left: `${at}%` }}>
        <span className="absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-lg font-bold text-navy shadow-lg group-focus-within:bg-sun">‹ ›</span>
      </div>
      <input type="range" min={0} max={100} value={at} aria-label={t('sunTime')} aria-valuetext={`${t('morning')} ${at}%`} onChange={(e) => setAt(+e.target.value)} className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0" />
    </div>
  );
}
