/** How often is each requirement read correctly? Usage: npm run eval:ai -- [dev|test] [--ai] */
import { readFileSync } from 'node:fs';
import { readStory } from '../src/lib/ai/read';
import { score, type TestStory } from '../src/lib/ai/score';
import type { Story } from '../src/lib/ai/schema';

const set = process.argv.includes('dev') ? 'dev' : 'test';
const useAi = process.argv.includes('--ai');
const stories = JSON.parse(readFileSync(new URL(`../data/stories-${set}.json`, import.meta.url), 'utf8')) as TestStory[];
const today = new Date('2026-12-26');
const sum: Record<string, [number, number]> = {};
(async () => {
  const ask = useAi ? (await import('../src/server/ai')).askStory : null;
  for (const s of stories) {
    const got: Story = ask ? await ask(s.text, s.lang) : readStory(s.text, today);
    const r = score(s, got);
    const t = (sum[s.lang] ??= [0, 0]);
    t[0] += r.right;
    t[1] += r.total;
    if (r.wrong.length) console.log(`[${s.lang}] ${s.text.slice(0, 50)}...\n   ${r.wrong.join('\n   ')}`);
  }
  console.log(`\n${set} stories, ${useAi ? 'language model' : 'offline reader'}`);
  for (const [k, [a, b]] of Object.entries(sum)) console.log(`${k}: ${a} of ${b} requirements correct (${((a / b) * 100).toFixed(1)}%)`);
})();
