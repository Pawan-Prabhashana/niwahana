'use client';
import { useEffect, useRef, useState } from 'react';
import { FilePlus2, Redo2, Save, Share2, Undo2 } from 'lucide-react';
import { type Needs, toRequest } from '@/lib/house/changes';
import type { LayoutRequest } from '@/lib/house/layout';
import { useT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import { loadSaved, openSample, useStore, type View } from '@/lib/store';
import { HouseView, stagesFromDates } from '../HouseView';
import { Plan2D } from '../Plan2D';
import { FullButton, Tabs, useFull } from '../ui';
import { Assistant } from './Assistant';
import { DesignPanel } from './DesignPanel';
import { Ideas } from './Ideas';
import { FamilyPanel, RoomsPanel, WhatIfPanel } from './LeftPanels';
import { NeedsForm } from './NeedsForm';
import { Photo } from './Photo';
import { ChecksPanel, CostsPanel, StagesPanel } from './RightPanels';
import { savePlan, ShareDialog } from './Share';
import { Start } from './Start';

type Step = 'start' | 'needs' | 'ideas' | 'photo' | 'work';
type Left = 'whatif' | 'design' | 'rooms' | 'family';
type Right = 'stages' | 'checks' | 'costs';

export function Studio({ account, begin }: { account: 'off' | 'out' | 'in'; begin?: 'photo' | 'sample' | 'new' }) {
  const { t } = useT();
  const [step, setStep] = useState<Step | null>(null);
  const [by, setBy] = useState<'ai' | 'rules' | 'form' | 'failed'>('rules');
  const request = useRef<LayoutRequest | null>(null);
  const seed = useRef(11);
  const s = useStore();

  // The saved plan is read from this device after the page loads, so the first step is chosen then.
  useEffect(() => {
    loadSaved();
    if (begin === 'photo') return setStep('photo');
    if (begin === 'sample') {
      openSample();
      return setStep('work');
    }
    setStep(begin !== 'new' && useStore.getState().project ? 'work' : 'start');
  }, [begin]);
  useEffect(() => {
    if (!step) return;
    window.scrollTo(0, 0);
    // Once a plan is open, refreshing the page must bring back this plan and not start again.
    if (step === 'work' && location.search) history.replaceState(null, '', location.pathname);
  }, [step]);
  if (!step) return <div className="grid grow place-items-center text-soft">{t('loading')}</div>;
  if (step === 'start')
    return (
      <Start onOpen={() => setStep('work')} onPhoto={() => setStep('photo')} onNeeds={(n, how) => { s.setNeeds(n); setBy(how); setStep('needs'); }} />
    );
  if (step === 'photo') return <Photo onBack={() => setStep('start')} onUse={(p) => { s.open(p); setStep('work'); }} />;
  if (step === 'needs' && s.needs)
    return (
      <NeedsForm value={s.needs} by={by} onBack={() => setStep('start')} onDone={(n: Needs, o) => {
        s.setNeeds(n);
        request.current = toRequest(n, o);
        seed.current = 11;
        s.design(request.current);
        setStep('ideas');
      }} />
    );
  if (step === 'ideas') return <Ideas onOpen={() => setStep('work')} onBack={() => setStep('needs')} onMore={() => request.current && s.design(request.current, (seed.current += 97))} />;
  return <Workspace account={account} onNew={() => setStep('start')} />;
}

function Workspace({ account, onNew }: { account: 'off' | 'out' | 'in'; onNew: () => void }) {
  const { t } = useT();
  const s = useStore();
  const { project: p, building, house, plan, mix, stage, view, blocked, busy, failed } = s;
  const [left, setLeft] = useState<Left>('whatif');
  const [right, setRight] = useState<Right>('stages');
  const [phone, setPhone] = useState<Left | Right>('stages');
  const [floor, setFloor] = useState<0 | 1>(0);
  const [share, setShare] = useState(false);
  const [save, setSave] = useState<'idle' | 'busy' | 'ok' | 'bad'>('idle');
  const [wide, setWide] = useState(true);
  const { ref: screen, full, toggle: toggleFull } = useFull<HTMLElement>();
  useEffect(() => {
    const m = matchMedia('(min-width: 1100px)');
    const f = () => setWide(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  useEffect(() => { if (save === 'ok' && s.dirty) setSave('idle'); }, [s.dirty, save]);

  if (!p) return <div className="grid grow place-items-center p-10"><button type="button" className="btn btn-main" onClick={onNew}>{t('newPlan')}</button></div>;
  const stageOf = plan?.best?.stageOf ?? stagesFromDates(p);
  const count = Math.max(1, ...Object.values(stageOf).map((v) => v + 1));
  const at = Math.min(stage, count - 1);
  const early = plan?.best?.early ?? [];
  const hasUp = !!p.slab;
  const showFloor = hasUp ? floor : 0;
  const label = `${t('tabHouse')}, ${t('stageN', { n: at + 1 })}`;

  const lefts = [{ id: 'whatif' as const, name: t('tabWhatIf') }, { id: 'design' as const, name: t('tabDesign') }, { id: 'rooms' as const, name: t('tabRooms'), mark: blocked.length > 0 }, { id: 'family' as const, name: t('tabFamily') }];
  const rights = [{ id: 'stages' as const, name: t('tabStages'), mark: !!plan && !plan.best }, { id: 'checks' as const, name: t('tabChecks') }, { id: 'costs' as const, name: t('tabCosts') }];
  const panel = (id: Left | Right) => {
    if (id === 'whatif') return <WhatIfPanel />;
    if (id === 'design') return <DesignPanel />;
    if (id === 'rooms') return <RoomsPanel />;
    if (id === 'family') return <FamilyPanel />;
    if (id === 'costs') return house ? <CostsPanel project={p} /> : <Blocked />;
    if (blocked.length || !house) return <Blocked />;
    if (failed) return <p role="alert" className="p-5 text-clay">{t('failed')}</p>;
    if (!plan) return <p className="p-5 text-soft" aria-live="polite">{t('planning')}</p>;
    const v = { project: p, house, plan, mix, stage: at, onStage: s.setStage };
    return <div className={busy ? 'opacity-60 transition-opacity' : ''} aria-busy={busy}>{id === 'stages' ? <StagesPanel {...v} /> : <ChecksPanel {...v} />}</div>;
  };
  const doSave = async () => {
    if (account !== 'in') return setShare(true);
    setSave('busy');
    await savePlan().then(() => setSave('ok'), () => setSave('bad'));
  };
  const tool = 'btn !min-h-10 !px-3 text-ink hover:bg-sky';

  const viewer = (
    <section ref={screen} aria-label={t('tabHouse')} className={`flex min-h-0 min-w-0 flex-col bg-page ${full ? 'fixed inset-0 z-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-card px-3 py-2">
        <div role="group" aria-label={t('tabHouse')} className="flex gap-1 rounded-xl bg-page p-1">
          {([['3d', 'view3d'], ['2d', 'view2d'], ['walk', 'viewWalk']] as [View, Key][]).map(([v, k]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => s.setView(v)} className="min-h-9 rounded-lg px-3.5 font-semibold text-soft transition-colors hover:text-ink aria-pressed:bg-white aria-pressed:text-blue aria-pressed:shadow-sm">{t(k)}</button>)}
        </div>
        <div className="flex">
          <FullButton full={full} onClick={toggleFull} className={tool} />
          <button type="button" className={tool} disabled={!s.past.length} onClick={s.undo} aria-label={t('undo')} title={t('undo')}><Undo2 size={19} aria-hidden /></button>
          <button type="button" className={tool} disabled={!s.future.length} onClick={s.redo} aria-label={t('redo')} title={t('redo')}><Redo2 size={19} aria-hidden /></button>
        </div>
      </div>
      <div className="relative min-h-0 grow">
        {building && view !== '2d' && <HouseView project={p} building={building} stage={at} stageOf={stageOf} early={early} walking={view === 'walk'} onWalk={(on) => s.setView(on ? 'walk' : '3d')} label={label} />}
        {building && view === '2d' && (
          <div className="flex h-full flex-col">
            {hasUp && <div className="glass absolute left-3 top-3 z-10 flex gap-1 p-1" role="group" aria-label={t('editingFloor')}>{([0, 1] as const).map((f) => <button key={f} type="button" aria-pressed={showFloor === f} onClick={() => setFloor(f)} className="min-h-9 rounded-md px-3 font-semibold aria-pressed:bg-navy aria-pressed:text-white">{t(f ? 'upperFloor' : 'groundFloor')}</button>)}</div>}
            <div className="min-h-0 grow p-3"><Plan2D project={p} building={building} floor={showFloor} stage={at} stageOf={stageOf} selected={s.selected} label={label}
              onSelect={(id) => { s.select(id); if (id) { setLeft('rooms'); if (!wide) setPhone('rooms'); } }}
              onChange={(r, done, exact) => s.edit((q) => ({ ...q, sample: false, rooms: q.rooms.map((x) => (x.id === r.id ? r : x)) }), { quiet: !done, exact })} /></div>
          </div>
        )}
      </div>
      <Assistant onDesign={() => { setLeft('design'); if (!wide) setPhone('design'); }} />
      <div className="border-t border-line bg-card px-5 pb-3 pt-2">
        <input type="range" className="range" min={0} max={count - 1} step={1} value={at} disabled={count < 2} aria-label={t('stageSlider')} aria-valuetext={t('stageN', { n: at + 1 })} style={{ '--fill': `${count < 2 ? 100 : (at / (count - 1)) * 100}%` } as React.CSSProperties} onChange={(e) => s.setStage(+e.target.value)} />
        <div className="flex justify-between">{Array.from({ length: count }, (_, i) => <button key={i} type="button" onClick={() => s.setStage(i)} aria-pressed={i === at} className="text-[0.9375rem] text-soft hover:text-ink aria-pressed:font-bold aria-pressed:text-ink">{t('stageN', { n: i + 1 })}</button>)}</div>
        {view === '3d' && <p className="hint mt-1 hidden text-center sm:block">{t('furnitureNote')}</p>}
      </div>
    </section>
  );

  return (
    <div data-workspace className="flex min-h-0 grow flex-col">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-card px-4 py-2">
        <h1 className="mr-auto min-w-0 truncate text-lg">{p.title || t(p.sample ? 'sampleName' : 'unnamed')}</h1>
        <button type="button" className={tool} onClick={() => { s.close(); onNew(); }}><FilePlus2 size={18} aria-hidden /> <span className="hidden sm:inline">{t('newPlan')}</span></button>
        <button type="button" className={tool} disabled={save === 'busy'} onClick={() => void doSave()}><Save size={18} aria-hidden /> <span className="max-sm:sr-only">{t(save === 'busy' ? 'saving' : save === 'ok' && !s.dirty ? 'saved' : 'save')}</span></button>
        <span role="status" className="sr-only">{save === 'ok' && !s.dirty ? t('saved') : ''}</span>
        <button type="button" className="btn btn-main !min-h-10" onClick={() => setShare(true)}><Share2 size={18} aria-hidden /> {t('share')}</button>
        {save === 'bad' && <p role="alert" className="w-full text-clay">{t('saveFail')}</p>}
      </div>
      {wide ? (
        <div className="grid h-0 min-h-[26rem] grow grid-cols-[18rem_minmax(0,1fr)_20.5rem] min-[1360px]:grid-cols-[21rem_minmax(0,1fr)_24rem] min-[1700px]:grid-cols-[23rem_minmax(0,1fr)_26rem]">
          <section aria-label={t('tabWhatIf')} className="flex min-h-0 flex-col border-r border-line bg-card"><Tabs label={t('tabHouse')} tabs={lefts} value={left} onChange={setLeft} /><div role="tabpanel" id={`panel-${left}`} aria-labelledby={`tab-${left}`} className="relative min-h-0 grow overflow-y-auto">{panel(left)}</div></section>
          {viewer}
          <section aria-label={t('tabStages')} className="flex min-h-0 flex-col border-l border-line bg-card"><Tabs label={t('tabStages')} tabs={rights} value={right} onChange={setRight} /><div role="tabpanel" id={`panel-${right}`} aria-labelledby={`tab-${right}`} className="relative min-h-0 grow overflow-y-auto">{panel(right)}</div></section>
        </div>
      ) : (
        <>
          <div className={`grid min-h-[24rem] ${view === 'walk' ? 'h-[82dvh]' : 'h-[62dvh]'}`}>{viewer}</div>
          <div className="sticky top-0 z-20"><Tabs label={t('tabStages')} tabs={[...rights, ...lefts]} value={phone} onChange={setPhone} /></div>
          <div role="tabpanel" id={`panel-${phone}`} aria-labelledby={`tab-${phone}`} className="min-h-96 grow bg-card">{panel(phone)}</div>
        </>
      )}
      <ShareDialog open={share} onClose={() => setShare(false)} account={account} />
    </div>
  );
}

function Blocked() {
  const { t } = useT();
  const blocked = useStore((s) => s.blocked);
  return <div role="alert" className="p-5"><ul className="space-y-2">{blocked.map((b) => <li key={b} className="border-l-4 border-clay bg-page p-3">{t(`b_${b}` as Key)}</li>)}</ul></div>;
}
