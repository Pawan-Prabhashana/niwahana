'use client';
import type { RefObject } from 'react';
import type { Building } from '@/lib/house/geometry';
import type { Project } from '@/lib/house/types';
import { partName, useT } from '@/lib/i18n';

/** A small plan that shows where the person stands. Choosing a room goes there. */
export function MiniMap({ project: p, building: b, here, floor, room, arrow, onGo }: { project: Project; building: Building; here: string[]; floor: 0 | 1; room: string | null; arrow: RefObject<SVGGElement | null>; onGo: (id: string) => void }) {
  const { t } = useT();
  const rooms = p.rooms.filter((r) => r.floor === floor && here.includes(r.id));
  const { w, d } = p.plot;
  return (
    <nav aria-label={t('miniMap')} className="glass w-44 p-1.5 @max-[44rem]:absolute @max-[44rem]:bottom-3 @max-[44rem]:right-3 @max-[44rem]:w-28">
      <svg viewBox={`-0.2 -0.2 ${w + 0.4} ${d + 0.4}`} className="block max-h-52 w-full @max-[44rem]:max-h-32">
        <rect x={0} y={0} width={w} height={d} rx={0.4} fill="#cfdcc0" />
        {floor === 1 && b.slab.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.d} fill="#b9bdb8" />)}
        {rooms.map((r) => (
          <g key={r.id} role="button" tabIndex={0} aria-label={partName(t, p, r.id)} className="group cursor-pointer outline-none" onClick={() => onGo(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onGo(r.id); } }}>
            <title>{partName(t, p, r.id)}</title>
            <rect x={r.x} y={r.y} width={r.w} height={r.d} stroke="#004aad" strokeWidth={0.16} className={`transition-colors group-hover:fill-sky group-focus-visible:fill-sun ${room === r.id ? 'fill-sun' : 'fill-white'}`} />
          </g>
        ))}
        {b.walls.filter((q) => q.floor === floor).flatMap((q) => q.openings.filter((o) => o.kind === 'door' && here.includes(o.room)).map((o) => {
          const c = q.from + o.at;
          const [x, y] = q.dir === 'h' ? [c, q.line] : [q.line, c];
          return <line key={`${q.id}${o.at}`} x1={q.dir === 'h' ? x - o.width / 2 : x} x2={q.dir === 'h' ? x + o.width / 2 : x} y1={q.dir === 'h' ? y : y - o.width / 2} y2={q.dir === 'h' ? y : y + o.width / 2} stroke="#fff" strokeWidth={0.24} />;
        }))}
        <g ref={arrow} className="pointer-events-none">
          <path d="M0 0 L-1.7 -2.8 A3.3 3.3 0 0 1 1.7 -2.8 Z" fill="#004aad" opacity={0.28} />
          <circle r={0.42} fill="#004aad" stroke="#fff" strokeWidth={0.16} />
        </g>
      </svg>
    </nav>
  );
}
