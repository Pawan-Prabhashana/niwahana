import { TaskInput } from '@/lib/ai/schema';
import { askAnything, askChange, askCommand, askStory } from '@/server/ai';
import { hasAi } from '@/server/env';
import { allow, body, fail, reply, sameSite, visitor } from '@/server/guard';

export const maxDuration = 60;

/** The only place the website talks to a language model. Stories are not stored. */
export async function POST(req: Request) {
  if (!hasAi()) return fail(503, 'ai-off');
  if (!sameSite(req)) return fail(403, 'other-site');
  if (!(await allow(`ai:${visitor(req)}`, 30, 600))) return fail(429, 'slow-down');
  const q = await body(req, TaskInput, 20_000);
  if (!q) return fail(400, 'bad-request');
  try {
    if (q.task === 'story') return reply({ story: await askStory(q.text, q.lang) });
    if (q.task === 'change') return reply({ changes: await askChange(q.text, q.lang, q.parts) });
    if (q.task === 'command') return reply({ commands: await askCommand(q.text, q.lang, q.parts) });
    return reply({ answer: (await askAnything(q.text, q.lang, q.facts)).slice(0, 2000).replace(/\s*\u2014\s*/g, ', ') });
  } catch (e) {
    console.error('AI request failed:', e instanceof Error ? e.message : e);
    return fail(502, 'ai-failed');
  }
}
