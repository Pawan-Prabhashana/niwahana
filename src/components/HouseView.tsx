'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Camera, DoorOpen, Home, LoaderCircle, Play, Route, Settings2, Square, Sun, Tag, Trees } from 'lucide-react';
import type { HouseScene, Quality, SceneState, ViewMode } from '@/lib/three/scene';
import { type Building, roofHeight, underSlab, WALL } from '@/lib/house/geometry';
import { SLAB_ID, type Project } from '@/lib/house/types';
import { n1, partName, useT } from '@/lib/i18n';
import { storage } from '@/lib/storage';
import { useViewer } from '@/lib/store';
import { aboutRoom, clock } from './studio/words';
import { MiniMap } from './MiniMap';

/** Stages guessed from the dates, so the house can still be shown when no plan fits. */
export function stagesFromDates(p: Project): Record<string, number> {
  const parts = [...p.rooms.filter((r) => !r.built).map((r) => [r.id, Math.max(r.due, p.family.moveIn)] as const), ...(p.slab && !p.slab.built ? [[SLAB_ID, p.slab.due] as const] : [])];
  const dates = [...new Set(parts.map((x) => x[1]))].sort((a, b) => a - b);
  return Object.fromEntries(parts.map(([id, d]) => [id, dates.indexOf(d)]));
}

const MONTHS = (lang: string) => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : `${lang}-LK`, { month: 'long' }).format(new Date(2026, i, 1)));

const QUALITY = ['auto', 'high', 'medium', 'low'] as const;
const savedQuality = (): Quality => {
  const q = storage.getItem('niwahana.quality') as Quality | null;
  return q && QUALITY.includes(q) ? q : 'auto';
};
const [DAWN, DUSK] = [6, 20];

interface Props {
  project: Project;
  building: Building;
  stage: number;
  stageOf: Record<string, number>;
  early: string[];
  /** Controlled by the 2D, 3D and Walk buttons. */
  walking?: boolean;
  onWalk?: (on: boolean) => void;
  label: string;
}

/** The 3D house with its controls. */
export function HouseView({ project, building, stage, stageOf, early, walking = false, onWalk, label }: Props) {
  const { t, lang } = useT();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<HouseScene | null>(null);
  const arrow = useRef<SVGGElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const [ready, setReady] = useState(false);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const { roof, names, hour, month, around, go, set } = useViewer();
  const setHour = (h: number) => set({ hour: h });
  const setMonth = (m: number) => set({ month: m });
  /** The whole day passes by, one half hour after another, each with its own light. */
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState<'sun' | 'more' | null>(null);
  const [quality, setQuality] = useState<Quality>('auto');
  const [mode, setMode] = useState<ViewMode>('orbit');
  const [room, setRoom] = useState<string | null>(null);
  const [floor, setFloor] = useState<0 | 1>(0);
  const [touch, setTouch] = useState(false);
  const [saving, setSaving] = useState(false);
  /** The help text shows first, then a note about the neighbourhood, then nothing. */
  const [hint, setHint] = useState(0);
  const walkRef = useRef(onWalk);
  walkRef.current = onWalk;
  const here = project.rooms.filter((r) => r.built || (stageOf[r.id] ?? 99) <= stage);
  const slabHere = !!project.slab && (project.slab.built || (stageOf[SLAB_ID] ?? 99) <= stage);

  /** Room names float above the parts of the house that can be seen from above. */
  const places = useRef<{ id: string; x: number; y: number; z: number }[]>([]);
  places.current = names
    ? here.filter((r) => r.floor || !slabHere || !here.some((q) => q.floor && r.x + r.w / 2 > q.x && r.x + r.w / 2 < q.x + q.w && r.y + r.d / 2 > q.y && r.y + r.d / 2 < q.y + q.d))
      .map((r) => ({ id: r.id, x: r.x + r.w / 2, y: r.y + r.d / 2, z: !roof && !(slabHere && !r.floor && underSlab(project, r.id)) ? (r.floor ? 3 : 0) + 0.6 : slabHere && !r.floor && underSlab(project, r.id) ? WALL.height + 0.6 : roofHeight(building, r.floor, r.y + r.d / 2) + 0.5 }))
    : [];
  const follow = () => {
    const [w, h] = [host.current?.clientWidth ?? 0, host.current?.clientHeight ?? 0];
    const list = places.current.map((q) => ({ el: tags.current.get(q.id), at: scene.current?.project(q.x, q.y, q.z) ?? null })).sort((a, b) => (b.at?.y ?? 0) - (a.at?.y ?? 0));
    const taken: { x: number; y: number; w: number }[] = [];
    for (const { el, at } of list) {
      if (!el) continue;
      el.style.opacity = at ? '1' : '0';
      if (!at) continue;
      const me = { x: at.x * w, y: at.y * h, w: el.offsetWidth };
      // A name that would cover another one moves up.
      for (let i = 0; i < taken.length; i++) if (Math.abs(taken[i].x - me.x) < (taken[i].w + me.w) / 2 + 4 && Math.abs(taken[i].y - me.y) < 31) [me.y, i] = [taken[i].y - 31, -1];
      taken.push(me);
      el.style.transform = `translate(-50%, -100%) translate(${me.x.toFixed(1)}px, ${me.y.toFixed(1)}px)`;
    }
  };
  useLayoutEffect(follow);

  useEffect(() => {
    let gone = false;
    setTouch(matchMedia('(pointer: coarse)').matches);
    const q = savedQuality();
    setQuality(q);
    import('@/lib/three/scene')
      .then(({ HouseScene }) => {
        if (gone || !host.current) return;
        const s = new HouseScene(host.current, { quality: q });
        s.onRoom = setRoom;
        s.onBusy = setBusy;
        s.onFrame = follow;
        s.onPlace = (p) => {
          if (!p) return;
          setFloor(p.floor);
          arrow.current?.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${((-p.yaw * 180) / Math.PI).toFixed(1)})`);
        };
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
  const lane = around[inWalk ? 'walk' : 'orbit'];
  useEffect(() => {
    const s: SceneState = { project, building, stage, stageOf, early, highlight: true, future: true, roof, hour, month, around: lane };
    if (ready) scene.current?.update(s);
  }, [ready, project, building, stage, stageOf, early, roof, hour, month, lane]);

  useEffect(() => {
    setHint(inWalk ? 0 : lane ? 1 : 2);
    if (!inWalk && !lane) return;
    const later = inWalk ? [setTimeout(() => setHint(lane ? 1 : 2), 9000), setTimeout(() => setHint(2), 15000)] : [setTimeout(() => setHint(2), 7000)];
    return () => later.forEach(clearTimeout);
  }, [inWalk, lane]);

  useEffect(() => {
    if (!ready || !scene.current) return;
    if (walking && mode === 'orbit') scene.current.setMode('walk');
    if (!walking && mode !== 'orbit') scene.current.setMode('orbit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walking, ready]);

  // The assistant asked to go somewhere.
  useEffect(() => {
    if (!ready || !go) return;
    if (go.room === 'tour') scene.current?.setMode('tour');
    else scene.current?.goTo(go.room);
    set({ go: null });
  }, [go, ready, stage, set]);
  useEffect(() => {
    if (!playing) return;
    if (hour >= DUSK) return setPlaying(false);
    // The next half hour waits for the light of this one.
    const i = setTimeout(() => !busy && set({ hour: hour + 0.5 }), 420);
    return () => clearTimeout(i);
  }, [playing, hour, busy, set]);

  const save = (blob: Blob | string, name: string) => {
    const a = document.createElement('a');
    a.href = typeof blob === 'string' ? blob : URL.createObjectURL(blob);
    a.download = name;
    a.click();
    if (typeof blob !== 'string') setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const pickQuality = (q: Quality) => {
    setQuality(q);
    scene.current?.setQuality(q);
    storage.setItem('niwahana.quality', q);
  };

  if (bad) return <div className="grid h-full place-items-center p-8 text-center text-soft">{t('no3d')}</div>;
  /** Where the house has little room, buttons show only their icon. */
  const tight = '@max-[52rem]:sr-only';
  const chip = 'glass inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-3 text-[0.9375rem] font-semibold text-ink transition-colors hover:bg-white aria-pressed:bg-navy aria-pressed:text-white';
  const part = 'min-h-10 grow rounded-md px-2 text-[0.9375rem] font-semibold text-soft hover:text-ink aria-pressed:bg-white aria-pressed:text-ink aria-pressed:shadow-sm';

  return (
    <div className="@container relative h-full w-full overflow-hidden bg-[#dfe3e0]">
      <div ref={host} role="img" aria-label={label} className="h-full w-full" />
      {!ready && <div className="absolute inset-0 grid place-items-center text-soft" aria-live="polite">{t('loading')}</div>}
      {ready && (
        <>
          {!inWalk && names && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              {here.filter((r) => places.current.some((q) => q.id === r.id)).map((r) => (
                <span key={r.id} ref={(el) => { if (el) tags.current.set(r.id, el); else tags.current.delete(r.id); }} className="absolute left-0 top-0 whitespace-nowrap rounded-full bg-deep/85 px-3 py-1 text-sm font-semibold text-white shadow-md will-change-transform">
                  {partName(t, project, r.id)} <span className="num font-normal text-white/75">{n1(r.w * r.d)} m²</span>
                </span>
              ))}
            </div>
          )}
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-2">
            {!inWalk && <button type="button" className={chip} title={t('roofOn')} aria-pressed={roof} onClick={() => set({ roof: !roof })}><Home size={18} aria-hidden /> <span className={tight}>{t('roofOn')}</span></button>}
            {!inWalk && <button type="button" className={chip} title={t('names')} aria-pressed={names} onClick={() => set({ names: !names })}><Tag size={17} aria-hidden /> <span className={tight}>{t('names')}</span></button>}
            <button type="button" className={chip} title={t('around')} aria-pressed={lane} onClick={() => set({ around: { ...around, [inWalk ? 'walk' : 'orbit']: !lane } })}><Trees size={18} aria-hidden /> <span className={tight}>{t('around')}</span></button>
            <button type="button" className={chip} title={t(mode === 'tour' ? 'tourStop' : 'tour')} aria-pressed={mode === 'tour'} onClick={() => scene.current?.setMode(mode === 'tour' ? 'orbit' : 'tour')}>
              {mode === 'tour' ? <Square size={15} aria-hidden /> : <Route size={18} aria-hidden />} <span className={tight}>{t(mode === 'tour' ? 'tourStop' : 'tour')}</span>
            </button>
            {inWalk && (
              <label className={`${chip} relative`}>
                <DoorOpen size={18} aria-hidden /> <span className="sr-only">{t('goRoom')}</span>
                <select className="max-w-40 bg-transparent font-semibold outline-none @max-[30rem]:absolute @max-[30rem]:inset-0 @max-[30rem]:opacity-0" value="" onChange={(e) => e.target.value && scene.current?.goTo(e.target.value)}>
                  <option value="">{t('goRoom')}</option>
                  {here.map((r) => <option key={r.id} value={r.id}>{partName(t, project, r.id)}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="absolute right-3 top-3 flex flex-col items-end gap-2 @max-[36rem]:top-[4.1rem]">
            <div className="flex gap-2">
              <button type="button" className={chip} title={t('sunOpen')} aria-pressed={open === 'sun'} aria-expanded={open === 'sun'} onClick={() => setOpen(open === 'sun' ? null : 'sun')}><Sun size={18} aria-hidden /> <span className="sr-only">{t('sunOpen')}</span><span className="num" aria-hidden>{clock(hour)}</span></button>
              <button type="button" className={chip} title={t('quality')} aria-pressed={open === 'more'} aria-expanded={open === 'more'} onClick={() => setOpen(open === 'more' ? null : 'more')}><Settings2 size={18} aria-hidden /> <span className="sr-only">{t('quality')}</span></button>
            </div>
            {open === 'sun' && (
              <div className="glass w-72 max-w-[calc(100cqw-1.5rem)] space-y-4 p-4">
                <div className="flex gap-1 rounded-lg bg-page p-1">{([[8, 'morning'], [12, 'noon'], [18.5, 'evening']] as const).map(([h, k]) => <button key={k} type="button" className={part} aria-pressed={hour === h} onClick={() => setHour(h)}>{t(k)}</button>)}</div>
                <label className="block">
                  <span className="label flex justify-between">{t('sunTime')} <span className="num font-normal">{clock(hour)}</span></span>
                  <input type="range" className="range" min={DAWN} max={DUSK} step={0.5} value={hour} style={{ '--fill': `${((hour - 6) / 14) * 100}%` } as React.CSSProperties} aria-valuetext={clock(hour)} onChange={(e) => { setPlaying(false); setHour(+e.target.value); }} />
                </label>
                <button type="button" className="btn btn-line w-full" aria-pressed={playing} onClick={() => { if (!playing && hour >= DUSK - 0.5) setHour(DAWN); setPlaying(!playing); }}>{playing ? <Square size={15} aria-hidden /> : <Play size={17} aria-hidden />} {t(playing ? 'stopDay' : 'playDay')}</button>
                <label className="block">
                  <span className="label">{t('sunMonth')}</span>
                  <select className="field" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS(lang).map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
                </label>
              </div>
            )}
            {open === 'more' && (
              <div className="glass w-72 max-w-[calc(100cqw-1.5rem)] p-4">
                <p className="label" id="quality">{t('quality')}</p>
                <div role="group" aria-labelledby="quality" className="grid grid-cols-2 gap-1 rounded-lg bg-page p-1">{QUALITY.map((q) => <button key={q} type="button" className={part} aria-pressed={quality === q} onClick={() => pickQuality(q)}>{t(`q_${q}`)}</button>)}</div>
                <p className="hint mt-2">{t('qualityText')}</p>
              </div>
            )}
          </div>
          {busy && !playing && <p role="status" className="glass pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 px-3 py-2 text-[0.9375rem] font-semibold @max-[64rem]:top-auto @max-[64rem]:bottom-4 @max-[44rem]:bottom-auto @max-[44rem]:left-3 @max-[44rem]:top-[7rem] @max-[44rem]:max-w-[60%] @max-[44rem]:translate-x-0 @max-[44rem]:text-sm"><LoaderCircle size={17} className="animate-spin text-blue" aria-hidden /> {t('lightBusy')}</p>}
          {hint < 2 && !busy && mode !== 'tour' && <p className="glass pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[58%] px-4 py-2 text-center text-[0.9375rem] @max-[44rem]:inset-x-3 @max-[44rem]:bottom-auto @max-[44rem]:top-[7rem] @max-[44rem]:mx-0 @max-[44rem]:max-w-[62%] @max-[44rem]:px-3 @max-[44rem]:text-left @max-[44rem]:text-sm">{t(hint ? 'aroundNote' : touch ? 'walkHelpTouch' : 'walkHelp')}</p>}
          {!inWalk && (
            <div className="absolute bottom-3 right-3 flex gap-2">
              <button type="button" className={chip} title={t('picture')} aria-label={t('picture')} onClick={() => scene.current && save(scene.current.picture(), 'niwahana.jpg')}><Camera size={18} aria-hidden /></button>
              <button type="button" className={chip} title={t('model3d')} aria-label={t('model3d')} disabled={saving} onClick={async () => {
                if (!scene.current) return;
                setSaving(true);
                await scene.current.exportModel().then((b) => save(b, 'niwahana.glb')).catch(() => {});
                setSaving(false);
              }}>{saving ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <Box size={18} aria-hidden />}</button>
            </div>
          )}
          {inWalk && (
            <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2 @max-[44rem]:static">
              <p className="rounded-lg bg-deep/90 px-3 py-1.5 text-[0.9375rem] font-semibold text-white @max-[44rem]:absolute @max-[44rem]:left-3 @max-[44rem]:top-[4.1rem] @max-[44rem]:max-w-[55%] @max-[44rem]:truncate @max-[44rem]:text-sm" aria-live="polite">{t('youAreIn', { room: room ? partName(t, project, room) : t('outside') })}</p>
              <MiniMap project={project} building={building} here={here.map((r) => r.id)} floor={floor} room={room} arrow={arrow} onGo={(id) => scene.current?.goTo(id)} />
            </div>
          )}
          {mode === 'tour' && room && (
            <div aria-live="polite" className="pop pointer-events-none absolute inset-x-3 bottom-4 mx-auto w-fit max-w-[min(30rem,calc(100%-15rem))] rounded-2xl bg-deep/90 px-5 py-3.5 text-white shadow-xl @max-[44rem]:max-w-none">
              <p className="font-display text-lg font-bold">{partName(t, project, room)} <span className="num text-[0.9375rem] font-normal text-white/80">{n1((project.rooms.find((r) => r.id === room)?.w ?? 0) * (project.rooms.find((r) => r.id === room)?.d ?? 0))} m²</span></p>
              <p className="mt-0.5 text-[0.9375rem] leading-snug text-white/90">{project.rooms.find((r) => r.id === room)?.built ? t('built') + '.' : t('tourStage', { n: (stageOf[room] ?? 0) + 1 })} {aboutRoom(t, project, room, 'light')} {aboutRoom(t, project, room, 'air')}</p>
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
    <div ref={box} role="application" aria-label={label} className="absolute bottom-6 left-5 h-28 w-28 touch-none rounded-full border-2 border-white/70 bg-deep/40 backdrop-blur-sm"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}>
      <span className="absolute h-12 w-12 rounded-full bg-white/90 shadow" style={{ left: `calc(50% - 1.5rem + ${at.x * 32}px)`, top: `calc(50% - 1.5rem + ${at.y * 32}px)` }} />
    </div>
  );
}
