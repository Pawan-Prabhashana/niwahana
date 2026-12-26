import { describe, expect, it } from 'vitest';
import { candidates, evaluate, layoutCount, priceMixes, search, smallestFixes } from '@/lib/planner/engine';
import { sampleProblem, sampleProject } from '@/lib/house/sample';

/** Every planner number printed in the proposal. If one changes, the website no longer matches what we submitted. */
describe('numbers in the Devthon proposal', () => {
  const problem = sampleProblem(sampleProject());
  const { best, stats } = search(problem);

  it('compares 545,835 layouts and 17,466,720 plans', () => {
    expect(layoutCount(8)).toBe(545_835);
    expect(stats.considered).toBe(17_466_720);
    expect(stats.valid).toBe(396);
  });

  it('finds the Rs. 84.9 lakh plan with Rs. 2.8 lakhs of rework', () => {
    expect(best!.total).toBeCloseTo(84.9, 1);
    expect(best!.rework).toBeCloseTo(2.8, 5);
    expect(best!.rentPaid).toBeCloseTo(6, 0);
    expect(best!.stages.map((s) => +s.cost.toFixed(1))).toEqual([35.5, 24.8, 18.6]);
    expect(best!.stages.map((s) => Math.ceil(s.month))).toEqual([24, 52, 73]);
    expect(best!.stages.map((s) => s.parts)).toEqual([['living', 'kitchen', 'bath1', 'bed1'], ['bed2', 'slab'], ['bath2', 'upbed']]);
    expect(best!.early).toEqual(['foundation', 'wall:bed2']);
  });

  it('costs Rs. 89.4 lakhs with Rs. 11.1 lakhs of rework when nothing is prepared', () => {
    const none = search(problem, { noEarly: true }).best!;
    expect(none.total).toBeCloseTo(89.4, 1);
    expect(none.rework).toBeCloseTo(11.1, 5);
    expect(evaluate(problem, best!.stageOf, []).total).toBeCloseTo(89.4, 1);
  });

  it('offers Rs. 7.2 lakhs or 12 months when savings drop by Rs. 10 lakhs', () => {
    const less = { ...problem, savings: 10 };
    expect(search(less).best).toBeNull();
    const fix = smallestFixes(less);
    expect(fix.money).toBeCloseTo(7.2, 5);
    expect(fix.months).toBe(12);
  });

  it('prepares early in 886 of the 905 price mixes that fit', () => {
    const mix = priceMixes(problem, best!, candidates(problem), 1000);
    expect([mix.fits, mix.earlyWins, mix.samePlan]).toEqual([905, 886, 21]);
    expect(mix.medianSaving).toBeCloseTo(4.6, 1);
    expect(mix.chosen).toEqual({ foundation: 582, 'pipes:bath2': 790, 'wall:bed2': 721, roof: 579, 'water:bath2': 412 });
  });
});
