/**
 * The Niwahana planner.
 *
 * It looks at every way to group up to eight building parts into stages, together with
 * up to five early choices, and keeps the plan with the lowest total cost that meets every date.
 * Total cost = building + rework + restarting work + rent paid until the family moves in.
 *
 * All money is in Rs. lakhs and all dates are months from today.
 * The engine has no knowledge of rooms or prices. See problem.ts for how a house becomes a problem.
 */

export interface PlannerPart {
  id: string;
  cost: number;
  /** Month this part is needed by. */
  due: number;
  /** Must be in the first stage, because a family cannot move in without it. */
  first?: boolean;
  /** Parts that must be built earlier or in the same stage. */
  after?: string[];
}

/** Something small done early that avoids rework later. */
export interface EarlyChoice {
  id: string;
  /** Built with this part. */
  with: string;
  /** Helps this later part. */
  helps: string;
  now: number;
  /** Rework that appears if the choice was skipped and the later part comes in a later stage. */
  later: number;
}

/** Rework that cannot be avoided by preparing, only by building both parts together. */
export interface Join {
  id: string;
  first: string;
  second: string;
  cost: number;
}

export interface PlannerProblem {
  parts: PlannerPart[];
  early: EarlyChoice[];
  joins: Join[];
  /** Savings today. */
  savings: number;
  /** Saved every month. */
  monthly: number;
  /** Rent paid every month until move in. */
  rent: number;
  /** Cost of starting work again for each stage. */
  setup: number;
}

export interface StageResult {
  parts: string[];
  early: string[];
  cost: number;
  rework: number;
  /** Month the stage is fully paid for. */
  month: number;
}

export interface PlanResult {
  total: number;
  building: number;
  rework: number;
  rentPaid: number;
  moveIn: number;
  finish: number;
  stages: StageResult[];
  /** Stage number (from 0) for each part id. */
  stageOf: Record<string, number>;
  early: string[];
}

export interface SearchStats {
  /** Every layout and early choice combination that exists for this many parts. */
  considered: number;
  /** Combinations that passed the building rules and were priced. */
  priced: number;
  /** Combinations that also met every date. */
  valid: number;
  milliseconds: number;
}

export interface SearchOutcome {
  best: PlanResult | null;
  stats: SearchStats;
}

/** Most parts in one plan, and most parts that are free to move between stages. */
export const MAX_PARTS = 11;
export const MAX_FREE = 7;
export const fitsPlanner = (parts: number, first: number) => parts <= 8 || (parts <= MAX_PARTS && parts - first <= MAX_FREE);
export const MAX_EARLY = 5;

interface Compiled {
  n: number;
  m: number;
  cost: Float64Array;
  due: Float64Array;
  early: [number, number, number, number][];
  joins: [number, number, number][];
}

/** Every staged layout that obeys the building rules, packed as n bytes each plus its stage count. */
export interface Candidates {
  n: number;
  stages: Uint8Array;
  counts: Uint8Array;
  length: number;
}

/** How many ways n parts can be grouped into ordered stages (Fubini numbers: 545,835 for 8). */
export function layoutCount(n: number): number {
  const f = [1];
  for (let i = 1; i <= n; i++) {
    let sum = 0;
    let c = 1;
    for (let k = 1; k <= i; k++) {
      c = (c * (i - k + 1)) / k;
      sum += c * f[i - k];
    }
    f.push(Math.round(sum));
  }
  return f[n];
}

function compile(p: PlannerProblem): Compiled {
  const at = new Map(p.parts.map((x, i) => [x.id, i]));
  const idx = (id: string) => {
    const i = at.get(id);
    if (i === undefined) throw new Error(`Unknown part "${id}"`);
    return i;
  };
  return {
    n: p.parts.length,
    m: p.early.length,
    cost: Float64Array.from(p.parts, (x) => x.cost),
    due: Float64Array.from(p.parts, (x) => x.due),
    early: p.early.map((e) => [idx(e.with), idx(e.helps), e.now, e.later]),
    joins: p.joins.map((j) => [idx(j.first), idx(j.second), j.cost]),
  };
}

function check(p: PlannerProblem) {
  if (p.parts.length < 1 || !fitsPlanner(p.parts.length, p.parts.filter((x) => x.first).length)) throw new Error('Too many parts for one plan');
  if (p.early.length > MAX_EARLY) throw new Error(`The planner takes at most ${MAX_EARLY} early choices`);
  const nums = [p.savings, p.monthly, p.rent, p.setup, ...p.parts.flatMap((x) => [x.cost, x.due])];
  if (nums.some((x) => !Number.isFinite(x) || x < 0)) throw new Error('Money and dates must be zero or more');
}

/** Lists every layout that obeys the "first" and "after" rules. Prices and dates are not needed yet. */
export function candidates(p: PlannerProblem): Candidates {
  check(p);
  const n = p.parts.length;
  const at = new Map(p.parts.map((x, i) => [x.id, i]));
  const after: [number, number][] = [];
  p.parts.forEach((x, i) =>
    x.after?.forEach((id) => {
      const j = at.get(id);
      if (j !== undefined) after.push([i, j]);
    }),
  );
  const isFirst = p.parts.map((x) => !!x.first);
  const flat: number[] = [];
  const counts: number[] = [];
  const s = new Uint8Array(n);
  const walk = (i: number, k: number, used: number) => {
    if (i === n) {
      if (used !== (1 << k) - 1) return;
      for (const [a, b] of after) if (s[a] < s[b]) return;
      for (let q = 0; q < n; q++) flat.push(s[q]);
      counts.push(k);
      return;
    }
    // Stop early when there are not enough parts left to fill the empty stages.
    let empty = 0;
    for (let j = 0; j < k; j++) if (!((used >> j) & 1)) empty++;
    if (empty > n - i) return;
    if (isFirst[i]) {
      s[i] = 0;
      walk(i + 1, k, used | 1);
      return;
    }
    for (let j = 0; j < k; j++) {
      s[i] = j;
      walk(i + 1, k, used | (1 << j));
    }
  };
  for (let k = 1; k <= n; k++) walk(0, k, 0);
  return { n, stages: Uint8Array.from(flat), counts: Uint8Array.from(counts), length: counts.length };
}

const buffer = new Float64Array(MAX_PARTS);

/** Total cost of one plan, or Infinity when it misses a date. The hot loop of the search. */
function price(c: Compiled, p: PlannerProblem, st: Uint8Array, at: number, k: number, mask: number, limit: number): number {
  const { n, m, cost, due, early, joins } = c;
  const buf = buffer;
  for (let j = 0; j < k; j++) buf[j] = p.setup;
  for (let i = 0; i < n; i++) buf[st[at + i]] += cost[i];
  for (let e = 0; e < m; e++) {
    const x = early[e];
    if ((mask >> e) & 1) buf[st[at + x[0]]] += x[2];
    else if (st[at + x[1]] > st[at + x[0]]) buf[st[at + x[1]]] += x[3];
  }
  for (let e = 0; e < joins.length; e++) {
    const x = joins[e];
    if (st[at + x[1]] > st[at + x[0]]) buf[st[at + x[1]]] += x[2];
  }
  let sum = 0;
  let month = 0;
  let move = 0;
  for (let j = 0; j < k; j++) {
    sum += buf[j];
    if (j === 0) {
      // Rent and saving happen together until the family moves in.
      month = readyMonth(sum - p.savings, p.monthly - p.rent);
      move = month;
    } else month = Math.max(month, readyMonth(sum + p.rent * move - p.savings, p.monthly));
    if (sum + p.rent * move >= limit) return Infinity;
    for (let i = 0; i < n; i++) if (st[at + i] === j && month > due[i]) return Infinity;
  }
  return sum + p.rent * move;
}

function readyMonth(missing: number, perMonth: number): number {
  if (missing <= 0) return 0;
  return perMonth > 0 ? missing / perMonth : Infinity;
}

export interface SearchOptions {
  candidates?: Candidates;
  /** Only look at plans where nothing is prepared early. */
  noEarly?: boolean;
}

export function search(p: PlannerProblem, options: SearchOptions = {}): SearchOutcome {
  const t0 = now();
  check(p);
  const c = compile(p);
  const list = options.candidates ?? candidates(p);
  const masks = options.noEarly ? 1 : 1 << c.m;
  let best = Infinity;
  let bestUneven = Infinity;
  let bestAt = -1;
  let bestMask = 0;
  let valid = 0;
  for (let q = 0; q < list.length; q++) {
    for (let mask = 0; mask < masks; mask++) {
      const t = price(c, p, list.stages, q * list.n, list.counts[q], mask, Infinity);
      if (t === Infinity) continue;
      valid++;
      if (t > best + 1e-9) continue;
      // Two plans can cost the same. Prefer the one with more even stages, so spending is spread out.
      let uneven = 0;
      for (let j = 0; j < list.counts[q]; j++) uneven += buffer[j] * buffer[j];
      if (t < best - 1e-9 || uneven < bestUneven - 1e-6) {
        best = Math.min(best, t);
        bestUneven = uneven;
        bestAt = q;
        bestMask = mask;
      }
    }
  }
  const stats: SearchStats = {
    considered: layoutCount(c.n) * masks,
    priced: list.length * masks,
    valid,
    milliseconds: now() - t0,
  };
  return { best: bestAt < 0 ? null : describe(p, list, bestAt, bestMask), stats };
}

/** The cheapest total only. Stops looking at a plan as soon as it costs more than the best so far. */
export function cheapest(p: PlannerProblem, list: Candidates, noEarly = false): number {
  const c = compile(p);
  const masks = noEarly ? 1 : 1 << c.m;
  let best = Infinity;
  for (let q = 0; q < list.length; q++)
    for (let mask = 0; mask < masks; mask++) best = Math.min(best, price(c, p, list.stages, q * list.n, list.counts[q], mask, best));
  return best;
}

function describe(p: PlannerProblem, list: Candidates, q: number, mask: number): PlanResult {
  const stageOf: Record<string, number> = {};
  p.parts.forEach((x, i) => (stageOf[x.id] = list.stages[q * list.n + i]));
  return evaluate(p, stageOf, p.early.filter((_, e) => (mask >> e) & 1).map((e) => e.id));
}

/** Full details of one given plan. Dates are not enforced, so it can also describe a family's own plan. */
export function evaluate(p: PlannerProblem, stageOf: Record<string, number>, early: string[]): PlanResult {
  const k = Math.max(...p.parts.map((x) => stageOf[x.id])) + 1;
  const stages: StageResult[] = Array.from({ length: k }, () => ({ parts: [], early: [], cost: p.setup, rework: 0, month: 0 }));
  for (const x of p.parts) {
    const s = stages[stageOf[x.id]];
    s.parts.push(x.id);
    s.cost += x.cost;
  }
  const addRework = (second: string, cost: number) => {
    const s = stages[stageOf[second]];
    s.cost += cost;
    s.rework += cost;
  };
  for (const e of p.early) {
    if (early.includes(e.id)) {
      const s = stages[stageOf[e.with]];
      s.early.push(e.id);
      s.cost += e.now;
    } else if (stageOf[e.helps] > stageOf[e.with]) addRework(e.helps, e.later);
  }
  for (const j of p.joins) if (stageOf[j.second] > stageOf[j.first]) addRework(j.second, j.cost);
  let sum = 0;
  let month = 0;
  let move = 0;
  stages.forEach((s, j) => {
    sum += s.cost;
    if (j === 0) move = month = readyMonth(sum - p.savings, p.monthly - p.rent);
    else month = Math.max(month, readyMonth(sum + p.rent * move - p.savings, p.monthly));
    s.month = month;
  });
  const rework = stages.reduce((a, s) => a + s.rework, 0);
  const rentPaid = p.rent * move;
  return { total: sum + rentPaid, building: sum - rework, rework, rentPaid, moveIn: move, finish: month, stages, stageOf, early: [...early] };
}

export function meetsDates(p: PlannerProblem, r: PlanResult): boolean {
  return p.parts.every((x) => r.stages[r.stageOf[x.id]].month <= x.due + 1e-9);
}

export interface Fixes {
  /** More savings today, in lakhs. */
  money: number | null;
  /** Months to move the first stage back. */
  months: number | null;
  /** More saved every month, in lakhs. */
  monthly: number | null;
}

/** When nothing fits: the smallest single change that makes a plan possible. */
export function smallestFixes(p: PlannerProblem, list: Candidates = candidates(p)): Fixes {
  const fits = (q: PlannerProblem) => cheapest(q, list) < Infinity;
  const least = (max: number, step: number, change: (x: number) => PlannerProblem): number | null => {
    let hi = Math.round(max / step);
    if (!fits(change(hi * step))) return null;
    let lo = 0;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fits(change(mid * step))) hi = mid;
      else lo = mid;
    }
    return +(hi * step).toFixed(4);
  };
  return {
    money: least(2000, 0.1, (x) => ({ ...p, savings: p.savings + x })),
    months: least(360, 1, (x) => ({ ...p, parts: p.parts.map((q) => (q.first ? { ...q, due: q.due + x } : q)) })),
    monthly: least(100, 0.01, (x) => ({ ...p, monthly: p.monthly + x })),
  };
}

export interface PriceMix {
  mixes: number;
  /** Mixes where at least one plan met the dates. */
  fits: number;
  /** The recommended plan was still the cheapest. */
  samePlan: number;
  /** Preparing something early was cheaper, or the only way to fit. */
  earlyWins: number;
  /** Middle saving from preparing early, in lakhs. */
  medianSaving: number;
  /** How often each early choice was part of the cheapest plan. */
  chosen: Record<string, number>;
  /** Totals of the cheapest plan: 10th, 50th and 90th of 100. */
  range: [number, number, number];
}

/** Changes every price separately, many times, to see which advice survives. */
export function priceMixes(p: PlannerProblem, best: PlanResult, list: Candidates, mixes = 1000, seed = 404, onProgress?: (done: number) => void): PriceMix {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const vary = (x: number, r: number) => x * (1 - r + 2 * r * rnd());
  const chosen: Record<string, number> = Object.fromEntries(p.early.map((e) => [e.id, 0]));
  let fits = 0;
  let samePlan = 0;
  let earlyWins = 0;
  const saved: number[] = [];
  const totals: number[] = [];
  for (let i = 0; i < mixes; i++) {
    const f: PlannerProblem = {
      ...p,
      parts: p.parts.map((x) => ({ ...x, cost: vary(x.cost, 0.2) })),
      early: p.early.map((e) => {
        const nowCost = vary(e.now, 0.3);
        return { ...e, now: nowCost, later: vary(e.later, 0.3) };
      }),
      setup: vary(p.setup, 0.3),
      joins: p.joins.map((j) => ({ ...j, cost: vary(j.cost, 0.3) })),
    };
    const b = search(f, { candidates: list }).best;
    if (b) {
      fits++;
      totals.push(b.total);
      b.early.forEach((id) => chosen[id]++);
      const mine = evaluate(f, best.stageOf, best.early);
      if (meetsDates(f, mine) && mine.total <= b.total + 1e-6) samePlan++;
      const none = cheapest(f, list, true);
      if (none > b.total + 1e-6) earlyWins++;
      if (none < Infinity) saved.push(none - b.total);
    }
    if (onProgress && i % 50 === 49) onProgress(i + 1);
  }
  const sort = (a: number[]) => a.sort((x, y) => x - y);
  sort(saved);
  sort(totals);
  const pick = (a: number[], q: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
  return { mixes, fits, samePlan, earlyWins, medianSaving: pick(saved, 0.5), chosen, range: [pick(totals, 0.1), pick(totals, 0.5), pick(totals, 0.9)] };
}

const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
