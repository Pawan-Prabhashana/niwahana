'use client';
import { useEffect, useMemo, useState } from 'react';
import { toProblem } from '@/lib/house/problem';
import type { Project } from '@/lib/house/types';
import { useT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';
import type { PlanState } from '@/lib/store';
import type { Comment } from '@/server/plans';
import { HouseView, stagesFromDates } from './HouseView';
import { Plan2D } from './Plan2D';
import { ChecksPanel, CostsPanel, StagesPanel } from './studio/RightPanels';
import { FullButton, Tabs, useFull } from './ui';

/** What the server sends to a visitor. The plan itself is already worked out, without the family's money. */
export interface SharedData {
  project: Project;
  plan: PlanState;
  comments: Comment[];
  money: boolean;
  token: string;
}

export function CommentList({ list }: { list: Comment[] }) {
  const { t, lang } = useT();
  if (!list.length) return <p className="text-soft">{t('noComments')}</p>;
  return (
    <ul className="space-y-4">
      {list.map((c) => (
        <li key={c.id} className="border-l-4 border-line pl-4">
          <p className="font-semibold">{c.name} <span className="font-normal text-soft">{t(`r_${c.role}` as Key)}, {new Date(c.created_at).toLocaleDateString(lang === 'en' ? 'en-GB' : `${lang}-LK`, { timeZone: 'Asia/Colombo' })}</span></p>
          <p className="whitespace-pre-line break-words">{c.body}</p>
        </li>
      ))}
    </ul>
  );
}

export function Shared({ data }: { data: SharedData }) {
  const { t } = useT();
  const { project: p, plan } = data;
  const house = useMemo(() => toProblem(p), [p]);
  const stageOf = plan.best?.stageOf ?? stagesFromDates(p);
  const count = Math.max(1, ...Object.values(stageOf).map((v) => v + 1));
  const [stage, setStage] = useState(count - 1);
  const [view, setView] = useState<'3d' | '2d' | 'walk'>('3d');
  const [tab, setTab] = useState<'stages' | 'checks' | 'costs'>('stages');
  const [list, setList] = useState(data.comments);
  const [form, setForm] = useState({ name: '', role: 'family', body: '' });
  const [state, setState] = useState<'idle' | 'busy' | 'bad'>('idle');
  const { ref: screen, full, toggle: toggleFull } = useFull<HTMLDivElement>();
  useEffect(() => { setStage((s) => Math.min(s, count - 1)); }, [count]);
  const send = async () => {
    setState('busy');
    try {
      const r = await fetch(`/api/shared/${data.token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
      if (!r.ok) throw new Error();
      setList([...list, ((await r.json()) as { comment: Comment }).comment]);
      setForm({ ...form, body: '' });
      setState('idle');
    } catch {
      setState('bad');
    }
  };
  const v = { project: p, house, plan, mix: null, stage, onStage: setStage, locked: true, hideMoney: !data.money };
  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <div className="px-5 py-6"><h1 className="text-3xl">{p.title || t('sharedBy')}</h1><p className="mt-1 text-soft">{t('sharedNote')}</p></div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_27rem]">
        <div>
          <div ref={screen} className={full ? 'fixed inset-0 z-50 flex flex-col bg-page' : ''}>
          <div className="flex border-y border-line bg-card p-2"><div className="flex gap-1 rounded-xl bg-page p-1">{([['3d', 'view3d'], ['2d', 'view2d'], ['walk', 'viewWalk']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className="min-h-9 rounded-lg px-4 font-semibold text-soft hover:text-ink aria-pressed:bg-white aria-pressed:text-blue aria-pressed:shadow-sm">{t(n)}</button>)}</div><FullButton full={full} onClick={toggleFull} className="btn ml-auto !min-h-10 !px-3 text-ink hover:bg-sky" /></div>
          <div className={full ? 'min-h-0 grow' : 'h-[62vh]'}>{view === '2d' ? <div className="h-full p-3"><Plan2D project={p} building={house.building} stage={stage} stageOf={stageOf} label={t('view2d')} /></div> : <HouseView project={p} building={house.building} stage={stage} stageOf={stageOf} early={plan.best?.early ?? []} walking={view === 'walk'} onWalk={(on) => setView(on ? 'walk' : '3d')} label={t('stageN', { n: stage + 1 })} />}</div>
          <div className="flex gap-2 border-y border-line bg-card p-3">{Array.from({ length: count }, (_, i) => <button key={i} type="button" aria-pressed={stage === i} onClick={() => setStage(i)} className="btn btn-line !min-h-10 aria-pressed:!bg-blue aria-pressed:!text-white">{t('stageN', { n: i + 1 })}</button>)}</div>
          </div>
          <section className="max-w-3xl px-5 py-10">
            <h2 className="text-2xl">{t('comments')}</h2>
            <div className="mt-4"><CommentList list={list} /></div>
            <form className="mt-8 grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <div><label className="label" htmlFor="cn">{t('commentName')}</label><input id="cn" className="field" required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label className="label" htmlFor="cr">{t('commentRole')}</label><select id="cr" className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{(['family', 'builder', 'professional', 'student'] as const).map((r) => <option key={r} value={r}>{t(`r_${r}`)}</option>)}</select></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="cb">{t('commentText')}</label><textarea id="cb" className="field min-h-28" required maxLength={1000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
              <div className="sm:col-span-2"><button type="submit" className="btn btn-main" disabled={state === 'busy'}>{t('commentSend')}</button>{state === 'bad' && <p role="alert" className="mt-2 text-clay">{t('accFail')}</p>}</div>
            </form>
          </section>
        </div>
        <div className="border-l border-line bg-card"><Tabs label={t('tabStages')} value={tab} onChange={setTab} tabs={[{ id: 'stages', name: t('tabStages') }, { id: 'checks', name: t('tabChecks') }, { id: 'costs', name: t('tabCosts') }]} />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>{tab === 'stages' ? <StagesPanel {...v} /> : tab === 'checks' ? <ChecksPanel {...v} /> : <CostsPanel project={p} />}</div></div>
      </div>
    </div>
  );
}
