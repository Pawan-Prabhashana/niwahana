'use client';
import { build } from '@/lib/house/geometry';
import { n1, useT } from '@/lib/i18n';
import { REAL_HOMES } from '@/lib/ml/facts';
import { useStore } from '@/lib/store';
import { Plan2D } from '../Plan2D';

export function Ideas({ onBack, onMore, onOpen }: { onOpen: () => void; onBack: () => void; onMore: () => void }) {
  const { t } = useT();
  const { ideas, drawing, open } = useStore();
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <h1 className="text-3xl sm:text-4xl">{t('ideasTitle')}</h1>
      <p className="mt-2 max-w-prose text-lg text-soft">{t('ideasText')}</p>
      <div aria-live="polite" className="mt-8">
        {drawing && <p className="grid min-h-72 place-items-center rounded-2xl bg-card text-lg text-soft">{t('ideasDrawing')}</p>}
        {ideas && !ideas.length && <p className="rounded-r-lg border-l-4 border-clay bg-card p-4 text-lg">{t('ideasNone')}</p>}
        {ideas && ideas.length > 0 && (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ideas.map((x, i) => {
              const b = build(x.project);
              const ground = x.project.rooms.filter((r) => r.floor === 0).reduce((a, r) => a + r.w * r.d, 0);
              return (
                <li key={i} className="card flex flex-col overflow-hidden">
                  <div className="relative aspect-square"><div className="absolute inset-3"><Plan2D project={x.project} building={b} mini label={t('ideaName', { n: i + 1 })} /></div></div>
                  <div className="flex grow flex-col border-t border-line p-4">
                    <h2 className="text-lg">{t('ideaName', { n: i + 1 })}</h2>
                    <p className="num text-[0.9375rem] text-soft">{n1(ground)} m²</p>
                    {x.familiar !== null && (
                      <div className="mt-3">
                        <p className="flex justify-between text-[0.9375rem] font-semibold"><span>{t('familiar')}</span><span className="num">{x.familiar} / 100</span></p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-blue" style={{ width: `${x.familiar}%` }} /></div>
                        <p className="hint mt-1">{t('familiarText', { n: REAL_HOMES.toLocaleString('en') })}</p>
                      </div>
                    )}
                    <button type="button" className="btn btn-main mt-4" onClick={() => { open(x.project); onOpen(); }}>{t('ideasPick')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" className="btn btn-line" onClick={onMore} disabled={drawing}>{t('ideasMore')}</button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>{t('back')}</button>
      </div>
    </div>
  );
}
