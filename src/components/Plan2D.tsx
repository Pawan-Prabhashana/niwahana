'use client';
import { useMemo, useRef, useState } from 'react';
import { type Building, boundsOf, existsAt, isOpen, type Rect, type Wall, WALL } from '@/lib/house/geometry';
import { furnish } from '@/lib/house/furnish';
import { type Project, type Room, SLAB_ID } from '@/lib/house/types';
import { n1, partName, useT } from '@/lib/i18n';

interface Props {
  project: Project;
  building: Building;
  floor?: 0 | 1;
  stage?: number;
  stageOf?: Record<string, number>;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Called while dragging (quiet) and once at the end. */
  /** `exact` is set for the arrow keys: the room then stays precisely where it was put, even a hand's width from another. */
  onChange?: (r: Room, done: boolean, exact?: boolean) => void;
  /** Small picture for layout ideas. */
  mini?: boolean;
  label: string;
}

const FILL: Record<Room['kind'], string> = { living: '#f7efda', dining: '#f4ead2', kitchen: '#f6e0c4', bathroom: '#d3e4e8', bedroom: '#e6e3f1', veranda: '#e2ead3', store: '#e6e4dd', shop: '#f3d9cf' };
const step = (v: number) => Math.round(v * 10) / 10;

/** The floor plan. Dragging a room snaps it to its neighbours, so walls meet exactly. */
export function Plan2D({ project: p, building: b, floor = 0, stage, stageOf, selected, onSelect, onChange, mini, label }: Props) {
  const { t } = useT();
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'size'; dx: number; dy: number; start: Room } | null>(null);
  const rooms = p.rooms.filter((r) => r.floor === floor);
  const walls = b.walls.filter((w) => w.floor === floor);
  // Fill the screen with the house and a strip of land around it. The view stays still while a room is dragged.
  const frame = useRef<Rect | null>(null);
  if (!drag || !frame.current) {
    const box = boundsOf([...p.rooms, ...(b.stairs ? [b.stairs] : [])]);
    const m = mini ? 1 : 2.4;
    const x = Math.max(mini ? 0 : -1, box.x - m);
    const y = Math.max(mini ? 0 : -1, box.y - m);
    frame.current = { x, y, w: Math.min(p.plot.w + (mini ? 0 : 1), box.x + box.w + m) - x, d: Math.min(p.plot.d + (mini ? 0 : 1.1), box.y + box.d + m) - y };
  }
  const v = frame.current;
  const here = (id: string) => stage === undefined || !stageOf || existsAt(p, id, stage, stageOf);
  const items = useMemo(() => (mini ? [] : rooms.flatMap((r) => furnish(r, b))), [mini, rooms, b]);

  const at = (e: React.PointerEvent) => {
    const m = svg.current!.getScreenCTM()!;
    return { x: (e.clientX - m.e) / m.a, y: (e.clientY - m.f) / m.d };
  };
  const begin = (e: React.PointerEvent, r: Room, mode: 'move' | 'size') => {
    onSelect?.(r.id);
    if (!onChange || r.built) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const q = at(e);
    setDrag({ id: r.id, mode, dx: q.x - r.x, dy: q.y - r.y, start: r });
  };
  const next = (e: React.PointerEvent): Room | null => {
    const r = p.rooms.find((x) => x.id === drag?.id);
    if (!drag || !r) return null;
    const q = at(e);
    const others = p.rooms.filter((o) => o.id !== r.id && (o.floor === r.floor || r.floor === 1));
    const xs = others.flatMap((o) => [o.x, o.x + o.w]);
    const ys = others.flatMap((o) => [o.y, o.y + o.d]);
    const snapTo = (v: number, list: number[]) => list.filter((o) => Math.abs(o - v) < 0.46).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0];
    if (drag.mode === 'size') {
      const x = snapTo(q.x, xs) ?? q.x;
      const y = snapTo(q.y, ys) ?? q.y;
      return { ...r, w: Math.min(9, Math.max(1.2, step(x - r.x))), d: Math.min(9, Math.max(1.2, step(y - r.y))) };
    }
    let x = q.x - drag.dx;
    let y = q.y - drag.dy;
    const sx = [snapTo(x, xs), snapTo(x + r.w, xs)];
    const sy = [snapTo(y, ys), snapTo(y + r.d, ys)];
    if (sx[0] !== undefined) x = sx[0];
    else if (sx[1] !== undefined) x = sx[1] - r.w;
    if (sy[0] !== undefined) y = sy[0];
    else if (sy[1] !== undefined) y = sy[1] - r.d;
    return { ...r, x: step(Math.min(p.plot.w - r.w, Math.max(0, x))), y: step(Math.min(p.plot.d - r.d, Math.max(0, y))) };
  };
  const nudge = (e: React.KeyboardEvent, r: Room) => {
    const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (!k || !onChange || r.built) return;
    e.preventDefault();
    onChange(e.shiftKey ? { ...r, w: Math.max(1.2, step(r.w + k[0])), d: Math.max(1.2, step(r.d + k[1])) } : { ...r, x: step(Math.min(p.plot.w - r.w, Math.max(0, r.x + k[0]))), y: step(Math.min(p.plot.d - r.d, Math.max(0, r.y + k[1]))) }, true, true);
  };

  return (
    <svg ref={svg} viewBox={`${v.x} ${v.y} ${v.w} ${v.d}`} className="h-full w-full select-none" role={mini ? 'img' : 'group'} aria-label={label} style={{ touchAction: onChange ? 'none' : undefined }}
      onPointerDown={() => onSelect?.(null)}
      onPointerMove={(e) => { const r = next(e); if (r) onChange?.(r, false); }}
      onPointerUp={(e) => { const r = next(e); if (r) onChange?.(r, true); setDrag(null); }}
      onPointerCancel={() => setDrag(null)}>
      <rect x={0} y={0} width={p.plot.w} height={p.plot.d} fill="#c9d9a9" stroke="#8ea56c" strokeWidth={0.06} />
      {!mini && (
        <>
          <rect x={0} y={p.plot.d + 0.25} width={p.plot.w} height={0.75} fill="#9fa5a3" />
          <line x1={0.3} x2={p.plot.w - 0.3} y1={p.plot.d + 0.62} y2={p.plot.d + 0.62} stroke="#fff" strokeWidth={0.06} strokeDasharray="0.6 0.4" />
        </>
      )}
      {floor === 1 && b.slab.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.d} fill="#dcdfd8" stroke="#8d9490" strokeWidth={0.05} />)}
      {b.stairs && (floor === 1 || here(SLAB_ID) || !mini) && (
        <g opacity={here(SLAB_ID) ? 1 : 0.45}>
          <rect x={b.stairs.x} y={b.stairs.y} width={b.stairs.w} height={b.stairs.d} fill="#d5d8d1" stroke="#6d7773" strokeWidth={0.05} strokeDasharray={here(SLAB_ID) ? undefined : '0.2 0.15'} />
          {!mini && Array.from({ length: b.stairs.steps - 1 }, (_, i) => {
            const y = b.stairs!.up === 'rear' ? b.stairs!.y + 1 + (i * (b.stairs!.d - 1)) / (b.stairs!.steps - 1) : b.stairs!.y + (i * (b.stairs!.d - 1)) / (b.stairs!.steps - 1);
            return <line key={i} x1={b.stairs!.x} x2={b.stairs!.x + b.stairs!.w} y1={y} y2={y} stroke="#6d7773" strokeWidth={0.03} />;
          })}
        </g>
      )}
      {rooms.map((r) => {
        const on = here(r.id);
        const name = partName(t, p, r.id);
        const size = Math.min(0.46, (r.w - 0.3) / Math.max(5, name.length * 0.56));
        return (
          <g key={r.id} opacity={on ? 1 : 0.5} tabIndex={mini ? undefined : 0} role={mini ? undefined : 'button'} aria-label={mini ? undefined : `${name}, ${n1(r.w)} x ${n1(r.d)} m`} aria-pressed={mini ? undefined : selected === r.id}
            onPointerDown={mini ? undefined : (e) => { e.stopPropagation(); begin(e, r, 'move'); }} onKeyDown={(e) => nudge(e, r)} onFocus={() => onSelect?.(r.id)} style={{ cursor: onChange && !r.built ? 'move' : mini ? undefined : 'pointer', outline: 'none' }}>
            <rect x={r.x} y={r.y} width={r.w} height={r.d} fill={FILL[r.kind]} />
            {items.filter((f) => f.x > r.x && f.x < r.x + r.w && f.y > r.y && f.y < r.y + r.d).map((f) => (
              <g key={f.item} transform={`translate(${f.x} ${f.y}) rotate(${f.turn * 90})`} fill="#ffffff90" stroke="#8b8d86" strokeWidth={0.03}>
                {f.item === 'dining' && [-1, 1].flatMap((a) => [-1, 1].map((c) => <rect key={`${a}${c}`} x={a * f.w * 0.264 - 0.19} y={c * (f.d / 2 - 0.21) - 0.19} width={0.38} height={0.38} />))}
                <rect x={-f.w / 2} y={f.item === 'dining' ? -0.4 : -f.d / 2} width={f.w} height={f.item === 'dining' ? 0.8 : f.d} rx={f.item === 'toilet' ? 0.2 : 0.04} />
                {f.item === 'bed' && <><rect x={-f.w * 0.42} y={-f.d * 0.44} width={f.w * 0.38} height={0.34} /><rect x={f.w * 0.04} y={-f.d * 0.44} width={f.w * 0.38} height={0.34} /></>}
                {f.item === 'counter' && <><circle cx={f.w * 0.17} cy={0} r={0.1} /><circle cx={f.w * 0.17 + 0.3} cy={0} r={0.1} /><rect x={-f.w * 0.36} y={-0.18} width={0.45} height={0.36} /></>}
              </g>
            ))}
            {!mini && (
              <g pointerEvents="none" textAnchor="middle" fill="#14262b" style={{ paintOrder: 'stroke' }} stroke="#ffffffcc" strokeWidth={0.1}>
                <text x={r.x + r.w / 2} y={r.y + r.d / 2} fontSize={size} fontWeight={700}>{name}</text>
                <text x={r.x + r.w / 2} y={r.y + r.d / 2 + size * 1.15} fontSize={size * 0.85} className="num">{n1(r.w)} x {n1(r.d)}</text>
              </g>
            )}
            {selected === r.id && !mini && <rect x={r.x} y={r.y} width={r.w} height={r.d} fill="none" stroke="#f2b33d" strokeWidth={0.16} pointerEvents="none" />}
          </g>
        );
      })}
      <g pointerEvents="none">{walls.map((w) => <WallMark key={w.id} w={w} here={here} p={p} />)}</g>
      {onChange && rooms.filter((r) => r.id === selected && !r.built).map((r) => (
        <circle key={r.id} cx={r.x + r.w} cy={r.y + r.d} r={0.32} fill="#1f5fae" stroke="#fff" strokeWidth={0.09} style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => { e.stopPropagation(); begin(e, r, 'size'); }} />
      ))}
    </svg>
  );
}

function WallMark({ w, here, p }: { w: Wall; here: (id: string) => boolean; p: Project }) {
  const solid = [w.a, w.b].filter((id): id is string => !!id && !isOpen(p.rooms.find((r) => r.id === id)!.kind));
  if (!solid.length) return null;
  const on = solid.some(here);
  const width = solid.length === 1 ? WALL.outer : WALL.inner;
  const line = (s: number, e: number, k: string, props: React.SVGProps<SVGLineElement>) => (w.dir === 'h' ? <line key={k} x1={s} x2={e} y1={w.line} y2={w.line} {...props} /> : <line key={k} x1={w.line} x2={w.line} y1={s} y2={e} {...props} />);
  const out = [];
  let pos = w.from - width / 2;
  const wall = on ? { stroke: '#22343a', strokeWidth: width } : { stroke: '#1f5fae', strokeWidth: 0.07, strokeDasharray: '0.22 0.16' };
  for (const o of [...w.openings].sort((a, b) => a.at - b.at)) {
    const s = w.from + o.at - o.width / 2;
    const e = s + o.width;
    if (!here(o.room)) continue;
    out.push(line(pos, s, `w${s}`, wall));
    if (o.kind === 'window') out.push(line(s, e, `g${s}`, { stroke: '#ffffff', strokeWidth: width }), line(s, e, `h${s}`, { stroke: '#1f5fae', strokeWidth: 0.05 }));
    else {
      const into = w.b === o.room ? 1 : -1;
      const end = o.hinge === 'end';
      const [from, to] = end ? [e, s] : [s, e];
      out.push(
        w.dir === 'h' ? <path key={`d${s}`} d={`M${from} ${w.line}v${into * o.width}A${o.width} ${o.width} 0 0 ${into > 0 !== end ? 0 : 1} ${to} ${w.line}`} fill="none" stroke="#74452a" strokeWidth={0.05} />
          : <path key={`d${s}`} d={`M${w.line} ${from}h${into * o.width}A${o.width} ${o.width} 0 0 ${into > 0 !== end ? 1 : 0} ${w.line} ${to}`} fill="none" stroke="#74452a" strokeWidth={0.05} />,
      );
    }
    pos = e;
  }
  out.push(line(pos, w.to + width / 2, 'end', wall));
  return <>{out}</>;
}
