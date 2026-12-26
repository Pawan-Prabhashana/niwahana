import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { languageOf, readChange, readStory } from '@/lib/ai/read';
import { score, type TestStory } from '@/lib/ai/score';
import { applyChanges, partInfo, toNeeds, toRequest } from '@/lib/house/changes';
import { sampleProject } from '@/lib/house/sample';
import { askChange, askStory } from '@/server/ai';

const today = new Date('2026-12-26');
const load = (n: string) => JSON.parse(readFileSync(`data/stories-${n}.json`, 'utf8')) as TestStory[];

describe('the offline story reader', () => {
  for (const set of ['dev', 'test'])
    it.each(load(set).map((s) => [s.lang, s.text.slice(0, 40), s] as const))(`${set} story, %s: %s`, (_l, _t, s) => expect(score(s, readStory(s.text, today)).wrong).toEqual([]));
  it('knows which language it is reading', () => expect(['We have land', 'අපිට ඉඩමක් තියෙනවා', 'எங்களிடம் காணி உள்ளது'].map(languageOf)).toEqual(['en', 'si', 'ta']));
  it('never invents numbers that were not said', () => {
    const s = readStory('We want a nice house near the sea.', today);
    expect([s.savings, s.monthly, s.rent, s.people, s.plot]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
  it('marks every guess, so the family can correct it', () => expect(toNeeds({ rooms: [] }).guessed).toEqual(expect.arrayContaining(['savings', 'monthly', 'people', 'moveIn', 'plot'])));
  it('survives strange text', () => { for (const t of ['', '   ', '9'.repeat(2000), '((((', 'රු. රු. රු.', '\u200d\u200c', 'lakhs years months']) expect(() => toRequest(toNeeds(readStory(t, today)))).not.toThrow(); });
});

describe('What if messages', () => {
  const p = sampleProject();
  const read = (t: string) => readChange(t, partInfo(p), 24, today);
  it.each([
    ['Our savings are Rs. 10 lakhs less', [{ type: 'money', field: 'savings', op: 'add', value: -10 }]],
    ['අපේ ඉතිරි මුදල රුපියල් ලක්ෂ 10කින් අඩුයි', [{ type: 'money', field: 'savings', op: 'add', value: -10 }]],
    ['எங்கள் சேமிப்பு 10 லட்சம் குறைவு', [{ type: 'money', field: 'savings', op: 'add', value: -10 }]],
    ['We can only save 60,000 a month', [{ type: 'money', field: 'monthly', op: 'set', value: 0.6 }]],
    ['We want to move in 6 months earlier', [{ type: 'moveIn', op: 'add', value: -6 }]],
    ['Move in by 30 months', [{ type: 'moveIn', op: 'set', value: 30 }]],
    ['නිදන කාමර 2 අවුරුදු තුනකින් ඕන', [{ type: 'due', part: 'bed2', op: 'set', value: 36 }]],
    ['We want to add a small shop in 4 years', [{ type: 'addRoom', kind: 'shop', floor: 0, due: 48 }]],
    ["we don't need bathroom 2", [{ type: 'removeRoom', part: 'bath2' }]],
    ['hello there', []],
  ])('%s', (t, want) => expect(read(t)).toEqual(want));
  it('brings a bedroom forward when a parent moves in', () => {
    const next = applyChanges(p, read('My mother is moving in within 3 years'));
    expect(next.family.people).toBe(5);
    expect(next.rooms.find((r) => r.id === 'bed2')!.due).toBe(36);
    expect(p.family.people).toBe(4);
  });
  it('every example on the site is understood in all three languages', async () => {
    const all = { en: (await import('@/lib/i18n/en')).en, si: (await import('@/lib/i18n/si')).si, ta: (await import('@/lib/i18n/ta')).ta };
    for (const d of Object.values(all)) {
      expect([d.ex1, d.ex2, d.ex3, d.ex4].map((t) => read(t)[0]?.type), d.ex2).toEqual(['money', 'people', 'addRoom', 'moveIn']);
      const s = readStory(d.storyPlaceholder, today);
      expect([s.people, s.savings, s.monthly, s.rent, s.moveIn, s.plot?.perches]).toEqual([4, 20, 0.9, 0.25, 24, 10]);
      expect(s.rooms.map((r) => [r.kind, r.floor, r.due])).toEqual([['bedroom', 0, 60], ['bedroom', 1, 120]]);
    }
  });
});

describe('talking to a language model', () => {
  const answers: string[] = [];
  const sent: { url: string; body: { messages: { content: string }[] } }[] = [];
  beforeEach(() => {
    vi.stubEnv('AI_BASE_URL', 'https://ai.test/v1/');
    vi.stubEnv('AI_MODEL', 'test');
    vi.stubGlobal('fetch', async (url: string, o: { body: string }) => {
      sent.push({ url, body: JSON.parse(o.body) });
      const text = answers.shift();
      return text === undefined ? new Response('no', { status: 500 }) : Response.json({ choices: [{ message: { content: text } }] });
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); answers.length = sent.length = 0; });
  it('accepts a good answer', async () => {
    answers.push('```json\n{"people":4,"savings":20,"rooms":[{"kind":"bedroom","count":1,"floor":0,"due":60}]}\n```');
    expect((await askStory('We are 4', 'en')).savings).toBe(20);
    expect(sent[0].url).toBe('https://ai.test/v1/chat/completions');
  });
  it('asks again when the format is wrong, then gives up', async () => {
    answers.push('{"people":"four"}', '{"people":4,"rooms":[]}');
    expect((await askStory('We are 4', 'en')).people).toBe(4);
    expect(sent).toHaveLength(2);
    answers.push('sorry', 'still sorry');
    await expect(askStory('We are 4', 'en')).rejects.toThrow('format');
  });
  it('refuses impossible values and unknown actions', async () => {
    answers.push('{"changes":[{"type":"approve","value":1}]}', '{"changes":[{"type":"money","field":"savings","op":"add","value":99999999}]}');
    await expect(askChange('x', 'en', [])).rejects.toThrow('format');
  });
  it('tries again without extra settings when a model refuses them', async () => {
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (_u: string, o: { body: string }) => {
      calls.push(JSON.parse(o.body));
      return 'temperature' in calls.at(-1)! ? new Response('unsupported', { status: 400 }) : Response.json({ choices: [{ message: { content: '{"people":4,"rooms":[]}' } }] });
    });
    expect((await askStory('We are 4', 'en')).people).toBe(4);
    expect(calls).toHaveLength(2);
  });
  it('fails cleanly when the service is down', async () => expect(askStory('We are 4', 'en')).rejects.toThrow('500'));
});
