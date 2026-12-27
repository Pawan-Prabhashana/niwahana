'use client';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Maximize, Minimize, X } from 'lucide-react';
import { useT } from '@/lib/i18n';

/** A number box that lets people clear it and type, and only reports good values. */
export function NumberField({ label, value, onChange, unit, min = 0, max = 100000, step = 1, hint, note, className }: { label: string; value: number | null; onChange: (v: number | null) => void; unit?: string; min?: number; max?: number; step?: number; hint?: string; note?: ReactNode; className?: string }) {
  const id = useId();
  const [text, setText] = useState(value === null ? '' : String(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      setText(value === null ? '' : String(value));
      last.current = value;
    }
  }, [value]);
  const bad = text !== '' && (!Number.isFinite(+text) || +text < min || +text > max);
  return (
    <div className={className}>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} type="number" inputMode="decimal" className="field pr-20" value={text} min={min} max={max} step={step} aria-invalid={bad} aria-describedby={hint || note ? `${id}h` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const v = e.target.value === '' ? null : +e.target.value;
            if (v !== null && (!Number.isFinite(v) || v < min || v > max)) return;
            last.current = v;
            onChange(v);
          }}
          onBlur={() => bad && setText(value === null ? '' : String(value))} />
        {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[0.9375rem] text-soft">{unit}</span>}
      </div>
      {(hint || note) && <p id={`${id}h`} className="hint mt-1">{note ?? hint}</p>}
    </div>
  );
}

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useT();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title} className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl bg-card p-0 shadow-2xl text-ink backdrop:bg-deep/60 backdrop:backdrop-blur-sm">
      <div className="p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-2xl">{title}</h2>
          <button type="button" className="btn btn-quiet -mr-2 -mt-1" onClick={onClose} aria-label={t('close')}><X size={20} aria-hidden /></button>
        </div>
        {open && children}
      </div>
    </dialog>
  );
}

export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: { id: K; name: string; mark?: boolean }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="@container shrink-0 border-b border-line bg-card" data-tabs>
    <div className={`flex overflow-y-hidden ${tabs.length < 5 ? '' : 'overflow-x-auto'}`}
      onKeyDown={(e) => {
        const i = tabs.findIndex((x) => x.id === value);
        const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
        if (!tabs[n]) return;
        onChange(tabs[n].id);
        (e.currentTarget.children[n] as HTMLElement).focus();
      }}>
      {tabs.map((x) => (
        <button key={x.id} type="button" role="tab" id={`tab-${x.id}`} aria-selected={x.id === value} aria-controls={`panel-${x.id}`} tabIndex={x.id === value ? 0 : -1} onClick={() => onChange(x.id)}
          className={`relative min-h-12 grow font-semibold ${tabs.length < 5 ? 'px-2 @max-[24rem]:px-1.5 @max-[24rem]:text-[0.9375rem] @max-[24rem]:leading-tight' : 'shrink-0 whitespace-nowrap px-4'} ${tabs.length === 4 ? '@max-[24rem]:!text-[0.875rem]' : ''} text-soft hover:text-ink aria-selected:text-ink aria-selected:shadow-[inset_0_-3px_0_var(--color-blue)]`}>
          {x.name}{x.mark && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-clay align-middle" />}
        </button>
      ))}
    </div>
    </div>
  );
}

/** Makes one part of the page fill the screen. iPhones do not allow real full screen for this, so there it fills the page instead. */
export function useFull<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const change = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  useEffect(() => {
    if (!full) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.fullscreenElement) return;
      e.stopImmediatePropagation();
      setFull(false);
    };
    window.addEventListener('keydown', key, true);
    return () => {
      document.body.style.overflow = old;
      window.removeEventListener('keydown', key, true);
    };
  }, [full]);
  const toggle = () => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    } else {
      setFull(true);
      void ref.current?.requestFullscreen?.().catch(() => {});
    }
  };
  return { ref, full, toggle };
}

export function FullButton({ full, onClick, className }: { full: boolean; onClick: () => void; className: string }) {
  const { t } = useT();
  const name = t(full ? 'fullOff' : 'fullOn');
  return <button type="button" className={className} aria-pressed={full} onClick={onClick} title={name}>{full ? <Minimize size={18} aria-hidden /> : <Maximize size={18} aria-hidden />} <span className="max-md:sr-only">{name}</span></button>;
}
