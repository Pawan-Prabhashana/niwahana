/// <reference lib="webworker" />
import { suggestLayouts, type LayoutRequest } from '../house/layout';
import { candidates, evaluate, meetsDates, type PlannerProblem, priceMixes, search, smallestFixes } from './engine';

export type WorkerRequest =
  | { id: number; type: 'plan'; problem: PlannerProblem }
  | { id: number; type: 'layouts'; request: LayoutRequest; seed: number };

/** Everything slow runs here, so the page never freezes. */
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const q = e.data;
  try {
    if (q.type === 'layouts') {
      self.postMessage({ id: q.id, type: 'layouts', ideas: suggestLayouts(q.request, { milliseconds: 1600, seed: q.seed, tries: 20000 }) });
      return;
    }
    const list = candidates(q.problem);
    const { best, stats } = search(q.problem, { candidates: list });
    const noEarly = best ? search(q.problem, { candidates: list, noEarly: true }).best : null;
    // Everything at once is what most families imagine first, so it is worth showing next to the plan.
    const one = evaluate(q.problem, Object.fromEntries(q.problem.parts.map((p) => [p.id, 0])), []);
    self.postMessage({ id: q.id, type: 'plan', best, noEarly, stats, atOnce: one, atOnceFits: meetsDates(q.problem, one), fixes: best ? null : smallestFixes(q.problem, list) });
    if (best) {
      const size = list.length << q.problem.early.length;
      const mixes = size <= 5_000 ? 1000 : size <= 40_000 ? 200 : size <= 400_000 ? 40 : 0;
      if (mixes) self.postMessage({ id: q.id, type: 'mixes', mix: priceMixes(q.problem, best, list, mixes) });
    }
  } catch (err) {
    self.postMessage({ id: q.id, type: 'error', message: err instanceof Error ? err.message : 'error' });
  }
};
