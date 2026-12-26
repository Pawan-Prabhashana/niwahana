import type { Metadata } from 'next';
import { DeadLink } from '@/components/DeadLink';
import { Shared } from '@/components/Shared';
import { toProblem } from '@/lib/house/problem';
import type { Project } from '@/lib/house/types';
import { evaluate, meetsDates, search, smallestFixes } from '@/lib/planner/engine';
import type { PlanState } from '@/lib/store';
import { hasAccounts } from '@/server/env';
import { isToken } from '@/server/guard';
import { sharedPlan } from '@/server/plans';

export const metadata: Metadata = { title: 'Shared plan', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const got = hasAccounts() && isToken(token) ? await sharedPlan(token).catch(() => null) : null;
  if (!got) return <DeadLink />;
  // The plan needs the family's savings, so it is worked out here and the savings stay on the server.
  let plan: PlanState;
  try {
    const { problem } = toProblem(got.project);
    const { best, stats } = search(problem);
    const once = evaluate(problem, Object.fromEntries(problem.parts.map((p) => [p.id, 0])), []);
    plan = { best, stats, noEarly: best ? search(problem, { noEarly: true }).best : null, atOnce: once, atOnceFits: meetsDates(problem, once), fixes: !best && got.money ? smallestFixes(problem) : null };
  } catch {
    return <DeadLink />;
  }
  // Dates are removed too, because cost divided by time would give the savings away.
  const hide = (r: PlanState['best']) => (r ? { ...r, rentPaid: 0, total: r.total - r.rentPaid, moveIn: 0, finish: 0, stages: r.stages.map((s) => ({ ...s, month: 0 })) } : r);
  if (!got.money) plan = { ...plan, best: hide(plan.best), noEarly: hide(plan.noEarly), atOnce: hide(plan.atOnce)! };
  const project: Project = got.money ? got.project : { ...got.project, family: { ...got.project.family, savings: 0, monthly: 0, rent: 0 } };
  return <Shared data={{ project, plan, comments: got.comments, money: got.money, token }} />;
}
