'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { MODEL_MB, READER, REAL_HOMES, SWAP_TEST, STORY_TEST } from '@/lib/ml/facts';
import { SOURCE } from '@/lib/rates/central-2026';

const pct = (v: number) => `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;

/** The method, with its real test results and its limits. The details are in English, because they are written for judges and professionals. */
export function How({ ai }: { ai: boolean }) {
  const { t } = useT();
  const h = 'text-2xl sm:text-3xl';
  const row = 'grid gap-x-10 gap-y-3 border-t border-line py-10 md:grid-cols-[16rem_1fr]';
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-12">
      <h1 className="text-4xl sm:text-5xl">{t('navHow')}</h1>
      <p className="mt-4 max-w-[65ch] text-lg">{t('heroText')}</p>
      <ol className="my-10 grid gap-x-10 gap-y-6 sm:grid-cols-2">{([['how1', 'how1Text'], ['how2', 'how2Text'], ['how3', 'how3Text'], ['how4', 'how4Text']] as const).map(([a, b]) => <li key={a} className="border-l-4 border-sun pl-4"><h2 className="text-xl">{t(a)}</h2><p className="mt-1">{t(b)}</p></li>)}</ol>
      <div lang="en" className="[&_p]:max-w-[68ch] [&_p+p]:mt-3">
        <section className={row}><h2 className={h}>The planner</h2><div>
          <p>Eight building parts can be grouped into 545,835 staged layouts. Five early choices raise that to 17,466,720 plans. Rules remove the impossible ones first, and the rest are priced in your browser.</p>
          <p>The cheapest plan counts building, rework, restarting work for each stage, and rent paid until you move in. Every room has a date, so waiting for years is never the answer.</p>
          <p>When two plans cost the same, the one with more even stages wins. Then every price is changed separately, up to 1,000 times, to see which advice survives.</p>
        </div></section>
        <section className={row}><h2 className={h}>The prices</h2><div>
          <p>Walls, floors, roofs, doors, windows, pipes and wiring are measured from the 3D house. Each line is multiplied by a rate from the <a className="text-blue underline underline-offset-4" href={SOURCE.url}>{SOURCE.name}</a>.</p>
          <p>We add 16% to 26% for overheads and profit, as the schedule allows, and show a higher top value for small jobs. VAT is not included. The schedule has no price for floor tiles or railings, so those two are our own assumptions and are marked in the cost list.</p>
          <p>The sample family uses the test prices from our proposal. Its Costs tab shows the official estimate next to them.</p>
        </div></section>
        <section className={row}><h2 className={h}>Reading your story</h2><div>
          <p>{ai ? 'A language model turns your words into numbers and dates, checked against a fixed format.' : 'On this website, your words are read by rules that run on your own device.'} You confirm every line before anything is planned. AI never sets a price, picks a plan or approves a design.</p>
          <p>We wrote {STORY_TEST.stories} test stories with known answers. On its first run, before we corrected any mistakes, the reader that works without AI found these requirements:</p>
          <table className="num mt-4 w-full max-w-md"><tbody>{STORY_TEST.first.map((r) => <tr key={r.name} className="border-t border-line"><th scope="row" className="py-2 text-left font-semibold">{r.name}</th><td className="py-2">{r.right} of {r.total}</td><td className="py-2 text-right font-semibold">{pct(r.right / r.total)}</td></tr>)}</tbody></table>
          <p className="hint mt-2">We wrote these stories ourselves. Real families will phrase things in ways we did not think of.</p>
        </div></section>
        <section className={row}><h2 className={h}>Reading a floor plan</h2><div>
          <p>A small neural network, {MODEL_MB} MB in size, finds walls, doors, windows and rooms. It learned from pictures we drew from homes in <a className="text-blue underline underline-offset-4" href="https://github.com/m-agour/ResPlan">ResPlan</a>, with uneven light, tilted cameras and wobbly lines. It runs on your device, and your picture is never uploaded.</p>
          <p>On {READER.homes.toLocaleString('en')} homes it had never seen, not counting verandas:</p>
          <table className="num mt-4 w-full max-w-xl"><tbody>{READER.rows.map((r) => <tr key={r.name} className="border-t border-line"><th scope="row" className="py-2 text-left font-semibold">{r.name}</th><td className="py-2 text-right font-semibold">{pct(r.value)}</td></tr>)}</tbody></table>
          <p className="hint mt-2">These test pictures were drawn by our program. Photos of real paper plans, and hand drawings most of all, will do worse. That is why you can correct every room.</p>
        </div></section>
        <section className={row}><h2 className={h}>Comparing with real homes</h2><div>
          <p>A second network learned how rooms are arranged in {REAL_HOMES.toLocaleString('en')} real homes. When we swapped two rooms in homes it had never seen, it preferred the real arrangement {pct(SWAP_TEST)} of the time. It helps choose layout ideas.</p>
          <p>The homes come from online property listings and may not match Sri Lankan habits, so the score is a hint and not a rule.</p>
        </div></section>
        <section className={row}><h2 className={h}>What we do not know yet</h2><div>
          <p>Research shows that families build in stages, but not how often finished work gets broken. A pilot with real families must measure that. A civil engineer still needs to review our rules, and a quantity surveyor our costs.</p>
        </div></section>
        <section className={row}><h2 className={h}>Sources</h2><ul className="list-disc space-y-2 pl-5">
          <li>{SOURCE.name}.</li>
          <li>UDA Planning and Development Regulations 2021, Gazette 2235/54, for room sizes, windows, coverage and rear space.</li>
          <li>ResPlan, Abouagour and Garyfallidis, 2025. Data used under CC BY 4.0.</li>
          <li>Hirudini and Yamada, “Dynamism of House Plans”, Buildings 14(2), 522, 2024.</li>
        </ul></section>
      </div>
      <div className="rounded-2xl bg-sand p-6"><h2 className="text-xl">{t('honestTitle')}</h2><p className="mt-2 max-w-[70ch]">{t('honestText')}</p></div>
      <Link href="/plan" className="btn btn-main mt-8">{t('heroStart')}</Link>
    </div>
  );
}
