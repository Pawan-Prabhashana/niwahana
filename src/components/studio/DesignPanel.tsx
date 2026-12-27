'use client';
import { useMemo } from 'react';
import { Check, LoaderCircle, Sparkles } from 'lucide-react';
import { PRESETS } from '@/lib/ai/command';
import { build } from '@/lib/house/geometry';
import { type Better, GOALS, moved } from '@/lib/house/improve';
import { type Scores, scores } from '@/lib/house/score';
import { type Project, type Style, STYLES } from '@/lib/house/types';
import { n1, partName, useT, whole } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import { useStore, useViewer } from '@/lib/store';
import { Plan2D } from '../Plan2D';
import { lakhs } from './words';

/** What each choice looks like, as a colour people can recognise. */
const COLOUR: { [K in keyof Style]: Record<Style[K], string> } = {
  walls: { cream: '#f4e8d2', white: '#faf8f2', sand: '#e3c594', sage: '#b9c7a7', sky: '#b9d2dc', rose: '#e6bfae', terracotta: '#c9764f', grey: '#b4b7b6' },
  roof: { clay: '#a9482c', charcoal: '#4b5054', green: '#4d7059', silver: '#b4babf' },
  floor: { tile: '#ebe8e1', terrazzo: '#d9d2c2', red: '#9c3a2a', wood: '#c4935f', cement: '#a9a59d' },
  inside: { white: '#fbf8f1', warm: '#f3dfbf', sage: '#ced8c1', sky: '#cadce3', blush: '#efd3c6' },
  fabric: { olive: '#a9b0a6', ochre: '#c9a15a', indigo: '#5c7394', terracotta: '#b98a72', stone: '#a5a5a1' },
};
const USUAL: Style = { walls: 'cream', roof: 'clay', floor: 'tile', inside: 'white', fabric: 'olive' };

function Bar({ label, now, was }: { label: string; now: number; was?: number }) {
  const { t } = useT();
  const v = Math.round(now * 100);
  const w = was === undefined ? undefined : Math.round(was * 100);
  const up = w !== undefined && v > w;
  return (
    <div>
      <p className="flex justify-between gap-3 text-[0.9375rem]"><span className="font-semibold">{label}</span><span className="num">{w !== undefined && w !== v && <span className="mr-2 text-soft">{t('was', { n: w })}</span>}<strong className={up ? 'text-leaf' : ''}>{v}</strong><span className="text-soft">/100</span></span></p>
      <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ${up ? 'bg-leaf' : 'bg-blue'}`} style={{ width: `${v}%` }} />
        {w !== undefined && w < v && <div className="absolute inset-y-0 left-0 rounded-l-full bg-blue" style={{ width: `${w}%` }} />}
      </div>
    </div>
  );
}
function Bars({ s, was }: { s: Scores; was?: Scores }) {
  const { t } = useT();
  return <div className="space-y-2.5"><Bar label={t('sLight')} now={s.light} was={was?.light} /><Bar label={t('sAir')} now={s.air} was={was?.air} /><Bar label={t('sPrivacy')} now={s.privacy} was={was?.privacy} /></div>;
}

function Idea({ i, b, now, project }: { i: number; b: Better; now: Better; project: Project }) {
  const { t } = useT();
  const edit = useStore((s) => s.edit);
  const building = useMemo(() => build(b.project), [b.project]);
  const what = moved(project, b.project);
  const lines = what.flatMap((m) => {
    const room = partName(t, project, m.id);
    return [...(Math.hypot(m.dx, m.dy) > 1 ? [t('roomMoves', { room })] : []), ...(Math.abs(m.area) >= 0.5 ? [t(m.area > 0 ? 'roomGrows' : 'roomShrinks', { room, n: n1(Math.abs(m.area)) })] : [])];
  });
  const cost = b.scores.cost - now.scores.cost;
  return (
    <li className="overflow-hidden rounded-xl border-2 border-line bg-card">
      <div className="h-52 bg-[#dfe8cd] p-2"><Plan2D project={b.project} building={building} mini label={t('betterVersion', { n: i + 1 })} /></div>
      <div className="p-4">
        <h4 className="mb-3 font-display text-lg font-bold">{t('betterVersion', { n: i + 1 })}</h4>
        <Bars s={b.scores} was={now.scores} />
        <p className="num mt-3 flex justify-between text-[0.9375rem]"><span className="font-semibold">{t('sCost')}</span><span>{lakhs(t, b.scores.cost)} <span className={cost < 0 ? 'text-leaf' : 'text-soft'}>({cost > 0 ? '+' : cost < 0 ? '−' : ''}{n1(Math.abs(cost))})</span></span></p>
        {lines.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-[0.9375rem] text-soft">{lines.slice(0, 5).map((l) => <li key={l}>{l}</li>)}</ul>}
        <button type="button" className="btn btn-main mt-4 w-full" onClick={() => edit((q) => ({ ...b.project, title: q.title, family: q.family, style: q.style, story: q.story }))}><Check size={18} aria-hidden /> {t('betterUse')}</button>
      </div>
    </li>
  );
}

export function DesignPanel() {
  const { t } = useT();
  const { project: p, building, better, looking, improve, edit, view, setView } = useStore();
  const now = useMemo(() => (p && building ? scores(p, building) : null), [p, building]);
  if (!p || !now) return null;
  const style = { ...USUAL, ...(p.finish === 'basic' && !p.style?.floor ? { floor: 'cement' as const } : {}), ...p.style };
  const paint = (x: Partial<Style> | undefined) => {
    edit((q) => ({ ...q, style: x }));
    if (view === '2d') setView('3d');
    // Colours are best judged by day.
    if (useViewer.getState().hour > 17.5) useViewer.getState().set({ hour: 10 });
  };
  const same = (x: Partial<Style>) => Object.entries(x).every(([k, v]) => p.style?.[k as keyof Style] === v);
  return (
    <div className="p-5">
      <h2 className="text-xl">{t('goodTitle')}</h2>
      <div className="mt-3"><Bars s={now} /></div>
      <p className="hint mt-3">{t('goodNote')}</p>

      <section className="mt-7 border-t border-line pt-5">
        <h2 className="flex items-center gap-2 text-xl"><Sparkles size={20} className="text-blue" aria-hidden /> {t('betterTitle')}</h2>
        <p className="mt-1.5">{t('betterText')}</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('betterTitle')}>
          {GOALS.map((g) => (
            <button key={g} type="button" className="btn btn-line !min-h-10 !px-3.5 aria-pressed:!bg-blue aria-pressed:!text-white" aria-pressed={(looking ?? better?.goal) === g} disabled={!!looking} onClick={() => improve(g)}>
              {looking === g && <LoaderCircle size={16} className="animate-spin" aria-hidden />}{t(`goal_${g}`)}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {looking && <p className="mt-4 flex items-center gap-2 font-semibold text-blue"><LoaderCircle size={18} className="animate-spin" aria-hidden /> {t('betterBusy')}</p>}
          {better && !better.ideas.length && <p className="mt-4 rounded-r-lg border-l-4 border-leaf bg-page p-3">{t('betterNone')}</p>}
          {better && better.ideas.length > 0 && (
            <>
              <ul className="mt-4 space-y-4">{better.ideas.map((b, i) => <Idea key={i} i={i} b={b} now={better.now} project={p} />)}</ul>
              <p className="hint num mt-3">{t('betterCount', { n: whole(better.tried) })}</p>
            </>
          )}
        </div>
      </section>

      <section className="mt-7 border-t border-line pt-5">
        <h2 className="text-xl">{t('styleTitle')}</h2>
        <p className="mt-1.5">{t('styleText')}</p>
        <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label={t('styleTitle')}>
          {[{ id: 'none' as const, style: undefined }, ...PRESETS].map((x) => {
            const look = { ...USUAL, ...x.style };
            const on = x.style ? same(x.style) : !p.style || !Object.keys(p.style).length;
            return (
              <button key={x.id} type="button" aria-pressed={on} onClick={() => paint(x.style)} className="overflow-hidden rounded-xl border-2 border-line bg-card text-left transition-colors hover:border-blue aria-pressed:border-blue">
                {/* A tiny house in these colours. */}
                <svg viewBox="0 0 60 38" className="block w-full bg-[#cfe0ea]" aria-hidden><rect y="29" width="60" height="9" fill="#9db67a" /><path d="M6 17 30 5l24 12Z" fill={COLOUR.roof[look.roof]} /><rect x="10" y="17" width="40" height="15" fill={COLOUR.walls[look.walls]} /><rect x="26" y="20" width="7" height="12" fill="#6b4630" /><rect x="14" y="21" width="8" height="6" fill={COLOUR.fabric[look.fabric]} stroke="#fff" /><rect x="38" y="21" width="8" height="6" fill={COLOUR.inside[look.inside]} stroke="#fff" /><rect x="10" y="32" width="40" height="2" fill={COLOUR.floor[look.floor]} /></svg>
                <span className="block px-2 py-1.5 text-[0.875rem] font-semibold leading-tight">{t(`preset_${x.id}`)}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 space-y-4">
          {(Object.keys(STYLES) as (keyof Style)[]).map((k) => (
            <fieldset key={k}>
              <legend className="flex w-full justify-between text-[0.9375rem]"><span className="font-semibold">{t(`st_${k}`)}</span><span className="text-soft">{t(`sw_${style[k]}` as Key)}</span></legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {STYLES[k].map((v) => (
                  <button key={v} type="button" aria-pressed={style[k] === v} aria-label={`${t(`st_${k}`)}: ${t(`sw_${v}` as Key)}`} title={t(`sw_${v}` as Key)} onClick={() => paint({ ...p.style, [k]: v })}
                    className="grid h-10 w-10 place-items-center rounded-full border border-black/20 shadow-sm transition-transform hover:scale-110 aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-blue" style={{ background: (COLOUR[k] as Record<string, string>)[v] }} />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </section>
    </div>
  );
}
