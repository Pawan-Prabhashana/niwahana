'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, ImageUp, RotateCw } from 'lucide-react';
import { projectFromPhoto } from '@/lib/house/from-photo';
import { boundsOf } from '@/lib/house/geometry';
import { ROOM_KINDS, type RoomKind } from '@/lib/house/types';
import { useT } from '@/lib/i18n';
import { MODEL_MB } from '@/lib/ml/facts';
import type { FoundRoom } from '@/lib/ml/reader';
import { NumberField } from '../ui';

const TINT: Record<RoomKind, string> = { living: '#f2b33d', dining: '#f2b33d', kitchen: '#d9783c', bathroom: '#2c8fa8', bedroom: '#5a63b8', veranda: '#5f8f52', store: '#7b7b74', shop: '#ae4422' };

export function Photo({ onBack, onUse }: { onBack: () => void; onUse: (p: ReturnType<typeof projectFromPhoto>) => void }) {
  const { t } = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<{ el: ImageBitmap; turns: number } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'none' | 'fail'>('idle');
  const [rooms, setRooms] = useState<(FoundRoom & { skip?: boolean })[]>([]);
  const [width, setWidth] = useState<number | null>(10);
  const [built, setBuilt] = useState(false);

  const pick = async (file: Blob | null | undefined) => {
    if (!file) return;
    try {
      setImage({ el: await createImageBitmap(file, { imageOrientation: 'from-image' }), turns: 0 });
    } catch {
      setState('none');
    }
  };

  useEffect(() => {
    if (!image) return;
    let gone = false;
    setState('busy');
    (async () => {
      const { readPlan } = await import('@/lib/ml/reader');
      // Show a sharper copy than the small one the model reads.
      const c = canvas.current;
      if (c) {
        c.width = c.height = 760;
        const g = c.getContext('2d')!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 760, 760);
        g.translate(380, 380);
        g.rotate((image.turns * Math.PI) / 2);
        const k = 760 / Math.max(image.el.width, image.el.height);
        g.drawImage(image.el, (-image.el.width * k) / 2, (-image.el.height * k) / 2, image.el.width * k, image.el.height * k);
      }
      const got = await readPlan(image.el, image.el.width, image.el.height, image.turns);
      if (gone) return;
      setRooms(got);
      setState(got.length ? 'done' : 'none');
    })().catch(() => !gone && setState('fail'));
    return () => { gone = true; };
  }, [image]);

  const used = rooms.filter((r) => !r.skip);
  const box = boundsOf(used);
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10">
      <h1 className="text-3xl sm:text-4xl">{t('photoHead')}</h1>
      <p className="mt-2 max-w-prose text-lg text-soft">{t('photoHelp')}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <label className="btn btn-main focus-within:outline-3 focus-within:outline-sun"><ImageUp size={19} aria-hidden /> {t('photoPick')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <label className="btn btn-line sm:hidden"><Camera size={19} aria-hidden /> {t('photoCamera')}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button type="button" className="btn btn-line" onClick={async () => pick(await (await fetch('/sample-floor-plan.jpg')).blob())}>{t('photoSampleBtn')}</button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>{t('back')}</button>
      </div>
      <p className="hint mt-3">{t('photoFirst', { mb: MODEL_MB })}</p>
      <div className={`mt-8 grid gap-8 lg:grid-cols-2 ${image ? '' : 'hidden'}`}>
        <div>
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-card">
            <canvas ref={canvas} className="h-full w-full" role="img" aria-label={t('photoFound')} />
            <svg viewBox="0 0 1 1" className="absolute inset-0 h-full w-full" aria-hidden>
              {state === 'done' && used.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.d} fill={TINT[r.kind]} fillOpacity={0.42} stroke={TINT[r.kind]} strokeWidth={0.006} />)}
            </svg>
            {state === 'busy' && <p className="absolute inset-x-0 bottom-0 bg-navy/90 p-3 text-center font-semibold text-white" aria-live="polite">{t('photoReading')}</p>}
          </div>
          {image && <button type="button" className="btn btn-line mt-3" onClick={() => setImage({ ...image, turns: (image.turns + 1) % 4 })}><RotateCw size={18} aria-hidden /> {t('photoTurn')}</button>}
        </div>
        <div aria-live="polite">
          {state === 'none' && <p className="rounded-r-lg border-l-4 border-clay bg-card p-4 text-lg">{t('photoNone')}</p>}
          {state === 'fail' && <p className="rounded-r-lg border-l-4 border-clay bg-card p-4 text-lg">{t('photoFail')}</p>}
          {state === 'done' && (
            <>
              <h2 className="text-xl">{t('photoFound')}</h2>
              <p className="mt-1 text-soft">{t('photoFoundText')}</p>
              <ul className="rows mt-3 border-y border-line">
                {rooms.map((r, i) => (
                  <li key={i} className="flex items-center gap-3 py-2">
                    <span className="h-5 w-5 shrink-0" style={{ background: r.skip ? '#ccc' : TINT[r.kind] }} aria-hidden />
                    <select aria-label={`${t('rooms')} ${i + 1}`} className="field" value={r.skip ? '' : r.kind} onChange={(e) => setRooms(rooms.map((q, j) => (j === i ? (e.target.value ? { ...q, kind: e.target.value as RoomKind, skip: false } : { ...q, skip: true }) : q)))}>
                      {ROOM_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}
                      <option value="">{t('photoIgnore')}</option>
                    </select>
                    {width && box.w > 0 && <span className="num shrink-0 text-[0.9375rem] text-soft">{((r.w / box.w) * width).toFixed(1)} x {((r.d / box.w) * width).toFixed(1)} m</span>}
                  </li>
                ))}
              </ul>
              <NumberField className="mt-5 max-w-72" label={t('photoWidth')} unit={t('unitMetres')} value={width} min={3} max={30} step={0.1} onChange={setWidth} />
              <label className="mt-4 flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-blue" checked={built} onChange={(e) => setBuilt(e.target.checked)} /> {t('photoBuilt')}</label>
              <button type="button" className="btn btn-main mt-6" disabled={!width || !used.length} onClick={() => onUse(projectFromPhoto(used, width!, built))}>{t('photoUse')} <ArrowRight size={18} aria-hidden /></button>
              <p className="hint mt-2">{t('photoLater')}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
