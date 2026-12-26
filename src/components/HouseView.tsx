'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Footprints, Home, Route, Square, Sun, Trees } from 'lucide-react';
import type { HouseScene, SceneState, ViewMode } from '@/lib/three/scene';
import type { Building } from '@/lib/house/geometry';
import { SLAB_ID, type Project } from '@/lib/house/types';
import { partName, useT } from '@/lib/i18n';

/** Stages guessed from the dates, so the house can still be shown when no plan fits. */
export function stagesFromDates(p: Project): Record<string, number> {
  const parts = [...p.rooms.filter((r) => !r.built).map((r) => [r.id, Math.max(r.due, p.family.moveIn)] as const), ...(p.slab && !p.slab.built ? [[SLAB_ID, p.slab.due] as const] : [])];
  const dates = [...new Set(parts.map((x) => x[1]))].sort((a, b) => a - b);
  return Object.fromEntries(parts.map(([id, d]) => [id, dates.indexOf(d)]));
}

const MONTHS = (lang: string) => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : `${lang}-LK`, { month: 'long' }).format(new Date(2026, i, 1)));

interface Props {
  project: Project;
  building: Building;
  stage: number;
  stageOf: Record<string, number>;
  early: string[];
  /** Controlled by the 2D, 3D and Walk buttons. */
  walking?: boolean;
  onWalk?: (on: boolean) => void;
  /** Landing page: no buttons, just the house. */
  plain?: boolean;
  label: string;
}

export function HouseView({ project, building, stage, stageOf, early, walking = false, onWalk, plain, label }: Props) {
  const { t, lang } = useT();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<HouseScene | null>(null);
  const [ready, setReady] = useState(false);
  const [bad, setBad] = useState(false);
  const [roof, setRoof] = useState(true);
  const [sunOpen, setSunOpen] = useState(false);
  const [hour, setHour] = useState(10);
  const [month, setMonth] = useState(0);
  const [mode, setMode] = useState<ViewMode>('orbit');
  const [room, setRoom] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  /** The stage colours matter most from above, so the neighbourhood starts hidden there and shown in a walk. */
  const [around, setAround] = useState({ orbit: false, walk: true });
  /** The help text shows first, then a note about the neighbourhood, then nothing. */
  const [hint, setHint] = useState(0);
  const walkRef = useRef(onWalk);
  walkRef.current = onWalk;

  useEffect(() => {
    let gone = false;
    setTouch(matchMedia('(pointer: coarse)').matches);
    import('@/lib/three/scene')
      .then(({ HouseScene }) => {
        if (gone || !host.current) return;
        const s = new HouseScene(host.current, plain);
        s.onRoom = setRoom;
        s.onMode = (m) => {
          setMode(m);
          walkRef.current?.(m !== 'orbit');
        };
        scene.current = s;
        setReady(true);
      })
      .catch(() => setBad(true));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
    // The scene is made once. Later changes go through update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inWalk = mode !== 'orbit';
  const lane = !plain && around[inWalk ? 'walk' : 'orbit'];
  useEffect(() => {
    const s: SceneState = { project, building, stage, stageOf, early, highlight: true, future: true, roof, hour, month, around: lane };
    if (ready) scene.current?.update(s);
  }, [ready, project, building, stage, stageOf, early, roof, hour, month, lane]);

  useEffect(() => {
    setHint(inWalk ? 0 : lane ? 1 : 2);
    if (!inWalk && !lane) return;
    const later = inWalk ? [setTimeout(() => setHint(lane ? 1 : 2), 8000), setTimeout(() => setHint(2), 14000)] : [setTimeout(() => setHint(2), 7000)];
    return () => later.forEach(clearTimeout);
  }, [inWalk, lane]);

  useEffect(() => {
    if (!ready || !scene.current) return;
    if (walking && mode === 'orbit') scene.current.setMode('walk');
    if (!walking && mode !== 'orbit') scene.current.setMode('orbit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walking, ready]);

  const save = (blob: Blob | string, name: string) => {
    const a = document.createElement('a');
    a.href = typeof blob === 'string' ? blob : URL.createObjectURL(blob);
    a.download = name;
    a.click();
    if (typeof blob !== 'string') setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  if (bad) return <div className="grid h-full place-items-center p-8 text-center text-soft">{t('no3d')}</div>;
  const here = project.rooms.filter((r) => r.built || (stageOf[r.id] ?? 99) <= stage);
  /** Where the house has little room, buttons show only their icon. */
  const tight = '@max-[44rem]:sr-only';
  const chip = 'inline-flex min-h-10 items-center gap-1.5 bg-white/95 px-3 text-[0.9375rem] font-semibold text-ink shadow-sm hover:bg-sky aria-pressed:bg-navy aria-pressed:text-white';

  return (
    <div className="@container relative h-full w-full overflow-hidden">
      <div ref={host} role="img" aria-label={label} className="h-full w-full" />
      {!ready && <div className="absolute inset-0 grid place-items-center text-soft" aria-live="polite">{t('loading')}</div>}
      {ready && !plain && (
        <>
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-2">
            {!inWalk && <button type="button" className={chip} title={t('roofOn')} aria-pressed={roof} onClick={() => setRoof(!roof)}><Home size={17} aria-hidden /> <span className={tight}>{t('roofOn')}</span></button>}
            <button type="button" className={chip} title={t('sunOpen')} aria-pressed={sunOpen} aria-expanded={sunOpen} onClick={() => setSunOpen(!sunOpen)}><Sun size={17} aria-hidden /> <span className={tight}>{t('sunOpen')}</span></button>
            <button type="button" className={chip} title={t('around')} aria-pressed={lane} onClick={() => setAround({ ...around, [inWalk ? 'walk' : 'orbit']: !lane })}><Trees size={17} aria-hidden /> <span className={tight}>{t('around')}</span></button>
            <button type="button" className={chip} title={t(mode === 'tour' ? 'tourStop' : 'tour')} aria-pressed={mode === 'tour'} onClick={() => scene.current?.setMode(mode === 'tour' ? 'orbit' : 'tour')}>
              {mode === 'tour' ? <Square size={15} aria-hidden /> : <Route size={17} aria-hidden />} <span className={tight}>{t(mode === 'tour' ? 'tourStop' : 'tour')}</span>
            </button>
            {inWalk && (
              <label className={chip}>
                <Footprints size={17} aria-hidden /> <span className="sr-only">{t('goRoom')}</span>
                <select className="max-w-40 bg-transparent font-semibold outline-none" value="" onChange={(e) => e.target.value && scene.current?.goTo(e.target.value)}>
                  <option value="">{t('goRoom')}</option>
                  {here.map((r) => <option key={r.id} value={r.id}>{partName(t, project, r.id)}</option>)}
                </select>
              </label>
            )}
            {inWalk && <p className="inline-flex min-h-10 items-center bg-navy/90 px-3 text-[0.9375rem] font-semibold text-white" aria-live="polite">{t('youAreIn', { room: room ? partName(t, project, room) : t('outside') })}</p>}
          </div>
          {sunOpen && (
            <div className="absolute left-3 top-16 w-64 space-y-3 bg-white/95 p-4 shadow-md">
              <label className="block">
                <span className="label flex justify-between">{t('sunTime')} <span className="num font-normal">{`${Math.floor(hour)}:${hour % 1 ? '30' : '00'}`}</span></span>
                <input type="range" className="range" min={6} max={18} step={0.5} value={hour} style={{ '--fill': `${((hour - 6) / 12) * 100}%` } as React.CSSProperties} onChange={(e) => setHour(+e.target.value)} />
              </label>
              <label className="block">
                <span className="label">{t('sunMonth')}</span>
                <select className="field" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS(lang).map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
              </label>
            </div>
          )}
          {hint < 2 && <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[70%] bg-white/90 px-3 py-1.5 text-center text-[0.9375rem]">{t(hint ? 'aroundNote' : touch ? 'walkHelpTouch' : 'walkHelp')}</p>}
          {!inWalk && (
            <div className="absolute bottom-3 right-3 flex gap-2">
              <button type="button" className={chip} title={t('picture')} aria-label={t('picture')} onClick={() => scene.current && save(scene.current.picture(), 'niwahana.png')}><Camera size={18} aria-hidden /></button>
              <button type="button" className={chip} title={t('model3d')} aria-label={t('model3d')} onClick={async () => scene.current && save(await scene.current.exportModel(), 'niwahana.glb')}><Download size={18} aria-hidden /> <span className="hidden sm:inline">3D</span></button>
            </div>
          )}
          {inWalk && touch && <Stick label={t('walkPad')} onMove={(x, y) => scene.current?.setStick(x, y)} />}
        </>
      )}
    </div>
  );
}

/** A thumb pad for phones. */
function Stick({ label, onMove }: { label: string; onMove: (x: number, y: number) => void }) {
  const [at, setAt] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !box.current) return;
    const r = box.current.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.max(1, Math.hypot(x, y));
    x /= l;
    y /= l;
    setAt({ x, y });
    onMove(x, y);
  };
  const stop = () => {
    setAt({ x: 0, y: 0 });
    onMove(0, 0);
  };
  return (
    <div ref={box} role="application" aria-label={label} className="absolute bottom-14 left-4 h-28 w-28 touch-none rounded-full border-2 border-white/80 bg-navy/35"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}>
      <span className="absolute h-12 w-12 rounded-full bg-white/90 shadow" style={{ left: `calc(50% - 1.5rem + ${at.x * 32}px)`, top: `calc(50% - 1.5rem + ${at.y * 32}px)` }} />
    </div>
  );
}
