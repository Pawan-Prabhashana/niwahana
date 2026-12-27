'use client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Change } from './ai/schema';
import { build, type Building } from './house/geometry';
import { applyChanges, type Needs } from './house/changes';
import type { Goal, Improved } from './house/improve';
import type { LayoutIdea, LayoutRequest } from './house/layout';
import { blockers, type HouseProblem, toProblem } from './house/problem';
import { sampleProject } from './house/sample';
import { tidy } from './house/tidy';
import { ProjectSchema } from './house/schema';
import type { Project } from './house/types';
import type { Fixes, PlanResult, PriceMix, SearchStats } from './planner/engine';
import type { WorkerRequest } from './planner/answer';
import { storage } from './storage';

export interface PlanState {
  best: PlanResult | null;
  noEarly: PlanResult | null;
  atOnce: PlanResult;
  atOnceFits: boolean;
  stats: SearchStats;
  fixes: Fixes | null;
}
export type View = '2d' | '3d' | 'walk';

interface Store {
  project: Project | null;
  past: Project[];
  future: Project[];
  house: HouseProblem | null;
  building: Building | null;
  blocked: string[];
  plan: PlanState | null;
  mix: PriceMix | null;
  busy: boolean;
  failed: boolean;
  /** The plan before the last "What if?", for comparing. */
  before: { project: Project; plan: PlanState } | null;
  stage: number;
  view: View;
  selected: string | null;
  needs: Needs | null;
  ideas: LayoutIdea[] | null;
  drawing: boolean;
  /** Better versions of this house, and the goal they were searched for. */
  better: (Improved & { goal: Goal }) | null;
  looking: Goal | null;
  /** Id of the saved copy on the server, when signed in. */
  savedId: string | null;
  dirty: boolean;
  setNeeds: (n: Needs | null) => void;
  open: (p: Project, savedId?: string | null) => void;
  edit: (change: (p: Project) => Project, options?: { quiet?: boolean; exact?: boolean }) => void;
  whatIf: (changes: Change[]) => void;
  undo: () => void;
  redo: () => void;
  setStage: (n: number) => void;
  setView: (v: View) => void;
  select: (id: string | null) => void;
  design: (q: LayoutRequest, seed?: number) => void;
  improve: (goal: Goal) => void;
  close: () => void;
  saved: (id: string | null) => void;
}

let worker: Worker | null = null;
let blockedWorker = false;
let job = 0;
let layoutJob = 0;
let improveJob = 0;

function run(message: WorkerRequest) {
  if (!worker && !blockedWorker) {
    try {
      worker = new Worker(new URL('./planner/worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent) => receive(e.data);
      worker.onerror = () => useStore.setState({ busy: false, drawing: false, failed: true });
    } catch {
      blockedWorker = true;
    }
  }
  if (worker) return worker.postMessage(message);
  // Without workers the page does the work itself. It may stop for a moment, but the plan is the same.
  void import('./planner/answer').then(({ answer }) => answer(message, (m) => receive(m as Parameters<typeof receive>[0]))).catch(() => useStore.setState({ busy: false, drawing: false, failed: true }));
}

function receive(m: { id: number; type: string } & Record<string, never>) {
  const s = useStore.getState();
  if (m.type === 'layouts') {
    if (m.id === layoutJob) useStore.setState({ ideas: m.ideas, drawing: false });
    return;
  }
  if (m.type === 'improve') {
    if (m.id === improveJob && s.looking) useStore.setState({ better: { ...(m.better as Improved), goal: s.looking }, looking: null });
    return;
  }
  if (m.type === 'error' && s.looking) useStore.setState({ looking: null });
  if (m.id !== job) return;
  if (m.type === 'plan') {
    const plan = m as unknown as PlanState;
    const last = plan.best ? plan.best.stages.length - 1 : 0;
    useStore.setState({ plan, busy: false, failed: false, mix: null, stage: Math.min(Math.max(0, s.stage), last) });
  } else if (m.type === 'mixes') useStore.setState({ mix: m.mix });
  else if (m.type === 'error') useStore.setState({ busy: false, drawing: false, failed: true });
}

function derive(project: Project) {
  const blocked = blockers(project);
  let house: HouseProblem | null = null;
  try {
    house = blocked.filter((b) => b !== 'overlap').length ? null : toProblem(project);
  } catch {
    house = null;
  }
  // A house with something missing can still be seen and edited.
  return { project, blocked, house, building: house?.building ?? build(project) };
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Waits a moment while someone is dragging a wall, then plans once. */
function replan(wait = 0) {
  clearTimeout(timer);
  const id = ++job;
  const { house, blocked } = useStore.getState();
  if (!house || blocked.length) {
    useStore.setState({ plan: null, mix: null, busy: false });
    return;
  }
  useStore.setState({ busy: true });
  timer = setTimeout(() => run({ id, type: 'plan', problem: house.problem }), wait);
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      project: null, past: [], future: [], house: null, building: null, blocked: [], plan: null, mix: null, busy: false, failed: false, before: null,
      stage: 0, view: '3d', selected: null, needs: null, ideas: null, drawing: false, better: null, looking: null, savedId: null, dirty: false,
      setNeeds: (needs) => set({ needs }),
      open: (p, savedId = null) => {
        set({ ...derive(tidy(p)), past: [], future: [], before: null, stage: 0, plan: null, mix: null, selected: null, ideas: null, better: null, looking: null, savedId, dirty: !savedId });
        replan();
      },
      edit: (change, options) => {
        const { project, past } = get();
        if (!project) return;
        const made = change(project);
        // While a wall is being dragged it stays exactly under the finger. Letting go joins it to its neighbours.
        const next = options?.quiet || options?.exact || made.rooms === project.rooms ? made : tidy(made);
        set({ ...derive(next), dirty: true, before: null, ...(made.rooms === project.rooms && made.slab === project.slab && made.plot === project.plot ? {} : { better: null, looking: null }), ...(options?.quiet ? {} : { past: [...past.slice(-49), project], future: [] }) });
        replan(180);
      },
      whatIf: (changes) => {
        const { project, plan, past } = get();
        if (!project || !changes.length) return;
        set({ ...derive(tidy(applyChanges(project, changes))), before: plan ? { project, plan } : null, past: [...past.slice(-49), project], future: [], better: null, looking: null, dirty: true });
        replan();
      },
      undo: () => {
        const { past, project, future } = get();
        if (!past.length || !project) return;
        set({ ...derive(past[past.length - 1]), past: past.slice(0, -1), future: [project, ...future], before: null, better: null, looking: null, dirty: true });
        replan();
      },
      redo: () => {
        const { past, project, future } = get();
        if (!future.length || !project) return;
        set({ ...derive(future[0]), past: [...past, project], future: future.slice(1), before: null, better: null, looking: null, dirty: true });
        replan();
      },
      setStage: (stage) => set({ stage }),
      setView: (view) => set({ view }),
      select: (selected) => set({ selected }),
      design: (request, seed = 11) => {
        set({ drawing: true, ideas: null });
        run({ id: ++layoutJob, type: 'layouts', request, seed });
      },
      improve: (goal) => {
        const { project } = get();
        if (!project) return;
        set({ looking: goal, better: null });
        run({ id: ++improveJob, type: 'improve', project, goal, seed: 7 + improveJob * 13 });
      },
      close: () => {
        job++;
        set({ project: null, past: [], future: [], house: null, building: null, plan: null, mix: null, before: null, needs: null, ideas: null, better: null, looking: null, savedId: null, dirty: false, busy: false, view: '3d', selected: null });
      },
      saved: (savedId) => set({ savedId, dirty: false }),
    }),
    {
      name: 'niwahana-plan',
      storage: createJSONStorage(() => storage),
      version: 1,
      // Only the family's own data is kept on the device. Everything else is worked out again.
      partialize: (s) => ({ project: s.project, savedId: s.savedId, dirty: s.dirty }),
      // Pages load the saved plan themselves, after the first paint matches what the server sent.
      skipHydration: true,
    },
  ),
);

/** Loads the plan saved on this device, once per visit. Damaged or old data is ignored. */
export function loadSaved() {
  if (useStore.persist.hasHydrated()) return;
  void useStore.persist.rehydrate();
  const { project } = useStore.getState();
  if (!project) return;
  const ok = ProjectSchema.safeParse(project);
  if (!ok.success) return useStore.setState({ project: null, savedId: null });
  try {
    useStore.setState(derive(tidy(ok.data)));
  } catch {
    return useStore.setState({ project: null, savedId: null });
  }
  replan();
}

export const openSample = () => useStore.getState().open(sampleProject());

/** What the 3D view shows. The controls on the house and the assistant both change it. */
interface Viewer {
  hour: number;
  month: number;
  roof: boolean;
  names: boolean;
  around: { orbit: boolean; walk: boolean };
  /** A wish to go somewhere. The 3D view fulfils it as soon as it is ready. */
  go: { room: string | 'tour' } | null;
  set: (x: Partial<Omit<Viewer, 'set' | 'visit'>>) => void;
  visit: (room: string | 'tour') => void;
}
export const useViewer = create<Viewer>((set) => ({
  hour: 10, month: 0, roof: true, names: false,
  // The stage colours matter most from above, so the neighbourhood starts hidden there and shown in a walk.
  around: { orbit: false, walk: true },
  go: null,
  set,
  visit: (room) => set({ go: { room } }),
}));
