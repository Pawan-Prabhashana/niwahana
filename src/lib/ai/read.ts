import type { RoomKind } from '../house/types';
import type { Change, Lang, Story } from './schema';

/**
 * The offline reader. It understands the usual ways families describe land, money, dates and rooms
 * in Sinhala, Tamil and English, with rules instead of a language model. It is used when no AI key is set,
 * when the AI service fails, and as a second opinion on what the AI returned.
 */

export const languageOf = (t: string): Lang => {
  const si = (t.match(/[\u0D80-\u0DFF]/g) ?? []).length;
  const ta = (t.match(/[\u0B80-\u0BFF]/g) ?? []).length;
  return si + ta < 4 ? 'en' : si >= ta ? 'si' : 'ta';
};

const L = '\\p{L}\\p{M}\\u200d\\u200c';
const EN: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, eighteen: 18, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
/** Stems, longest first. Endings such as "කින්" or "க்குள்" may follow. */
const SI: [string, number][] = [['දොළහ', 12], ['දොළොස්', 12], ['දහඅට', 18], ['පහළොව', 15], ['විස්ස', 20], ['විසි', 20], ['තිහ', 30], ['තිස්', 30], ['හතලිහ', 40], ['පනහ', 50], ['පනස්', 50], ['හැට', 60], ['හැත්තෑ', 70], ['අසූ', 80], ['අනූ', 90], ['හතර', 4], ['තුන', 3], ['තුන්', 3], ['දෙක', 2], ['දෙ', 2], ['පහ', 5], ['පස්', 5], ['හය', 6], ['හත', 7], ['අට', 8], ['නවය', 9], ['දහය', 10], ['දහ', 10], ['එක', 1]];
const SI_NOT = /^(එකතු|එකට|එකම|පහළ|පහසු|පහත|හතරැස්|දෙන|දෙමා|දෙව|දෙයක්|දෙවන|තුන්වන|එකම|හයිය|දහස|දහදිය|පස්ස)/;
const TA: [string, number][] = [['பதினெட்டு', 18], ['பதினைந்து', 15], ['பன்னிரண்டு', 12], ['பன்னிரெண்டு', 12], ['இருபத', 20], ['இருபது', 20], ['முப்பத', 30], ['முப்பது', 30], ['நாற்பது', 40], ['ஐம்பத', 50], ['அறுபத', 60], ['எழுபத', 70], ['எண்பத', 80], ['தொண்ணூற', 90], ['இரண்ட', 2], ['ரெண்ட', 2], ['இரு', 2], ['மூன்ற', 3], ['மூணு', 3], ['நான்க', 4], ['நாலு', 4], ['ஐந்த', 5], ['அஞ்சு', 5], ['ஆறு', 6], ['ஏழு', 7], ['எட்டு', 8], ['ஒன்பது', 9], ['பத்த', 10], ['பத்து', 10], ['ஒன்ற', 1], ['ஒரு', 1]];
const TA_NOT = /^(இருக்|இருட்|இருள்|இருந்|இருப்|இருவ|ஒருவ|ஒருபோ|ஒருவேளை)/;

export function digits(text: string): string {
  let t = text.normalize('NFC').replace(/\b(rs|lkr)\.(?=\s*\d)/gi, '$1 ').replace(/(රු|ரூ)\.(?=\s*\d)/g, '$1 ').replace(/[\u0BE6-\u0BEF]/g, (c) => String(c.charCodeAt(0) - 0x0be6)).replace(/(\d)[, ](?=\d{3}(?!\d)|\d{2},\d{3})/g, '$1');
  t = t.replace(/\bone and a half\b|\b1 and a half\b/gi, '1.5').replace(/\btwo and a half\b/gi, '2.5').replace(/\bhalf a million\b/gi, '0.5 million').replace(/\ba (year|month)\b(?=.{0,14}(time|from now|half))/gi, '1 $1').replace(/\ba couple of\b/gi, '2');
  t = t.replace(/එක\s*හමාරක?|එකහමාර/g, '1.5 ').replace(/දෙක\s*හමාරක?|දෙකහමාර/g, '2.5 ').replace(/ஒன்றரை/g, '1.5 ').replace(/இரண்டரை/g, '2.5 ');
  t = t.replace(/ஐயாயிர/g, '5 ஆயிர').replace(/பத்தாயிர/g, '10 ஆயிர').replace(/(இருப|முப்ப|நாற்ப|ஐம்ப|அறுப|எழுப|எண்ப)தாயிர/g, '$1து ஆயிர');
  return t.replace(new RegExp(`[${L}]+`, 'gu'), (w) => {
    const low = w.toLowerCase();
    if (low in EN) return String(EN[low]);
    if (/^[\u0D80-\u0DFF]/.test(w) && !SI_NOT.test(w)) {
      const hit = SI.find(([s]) => w.startsWith(s) && /^(|ක්|කින්|කට|ක|කට|ේ|ට|ක්ම|කම|කුත්|කුයි|ක්ද|කක්|දෙනා|දෙනෙක්|දෙනෙකුට|ෙන්|ෙ|යි|කුට|කුට්|යක්|ේදී|කේදී|කදී|කෙන්|ෙකු|ැවිරිදි|කක|ස්)?$/.test(w.slice(s.length)));
      if (hit) return `${hit[1]} `;
    }
    if (/^[\u0B80-\u0BFF]/.test(w) && !TA_NOT.test(w)) {
      const hit = TA.find(([s]) => w.startsWith(s) && w.length - s.length <= 7);
      if (hit) return `${hit[1]} `;
    }
    return w;
  });
}

const NUM = '(\\d+(?:\\.\\d+)?)';
const LAKH = 'lakhs?|lacs?|ලක්ෂ[ය]?(?:ක්|යක්|කින්|යකින්|ෙක්)?|லட்ச[\\p{L}\\p{M}]*|இலட்ச[\\p{L}\\p{M}]*';
const MILLION = 'millions?|mn|mil|මිලියන[\\p{L}\\p{M}]*|மில்லியன்[\\p{L}\\p{M}]*';
const THOUSAND = 'thousands?|k|දහස[\\p{L}\\p{M}]*|දාහ[\\p{L}\\p{M}]*|දහසක්|ஆயிர[\\p{L}\\p{M}]*';
const CRORE = 'crores?|කෝටි[\\p{L}\\p{M}]*|கோடி[\\p{L}\\p{M}]*';
const RS = 'rs\\.?|lkr|rupees?|රු\\.?|රුපියල්|ரூ\\.?|ரூபாய்|ரூபா';
const YEAR = 'years?|yrs?|අවුරුදු|අවුරුද්ද[\\p{L}\\p{M}]*|වසර[\\p{L}\\p{M}]*|ஆண்டு[\\p{L}\\p{M}]*|வருட[\\p{L}\\p{M}]*|வருஷ[\\p{L}\\p{M}]*';
const MONTH = 'months?|මාස|மாத[\\p{L}\\p{M}]*|மாச[\\p{L}\\p{M}]*';

interface Found {
  at: number;
  end: number;
  value: number;
}

export function money(t: string): Found[] {
  const out: Found[] = [];
  const take = (re: RegExp, f: (m: RegExpExecArray) => number | null) => {
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const v = f(m);
      if (v !== null && !out.some((o) => m!.index < o.end && o.at < m!.index + m![0].length)) out.push({ at: m.index, end: m.index + m[0].length, value: v });
    }
  };
  const scale = (u: string) => (new RegExp(`^(${LAKH})$`, 'iu').test(u) ? 1 : new RegExp(`^(${MILLION})$`, 'iu').test(u) ? 10 : new RegExp(`^(${CRORE})$`, 'iu').test(u) ? 100 : 0.01);
  const U = `${LAKH}|${MILLION}|${CRORE}|${THOUSAND}`;
  take(new RegExp(`${NUM}\\s*(${U})(?![${L}])`, 'giu'), (m) => +m[1] * scale(m[2]));
  take(new RegExp(`(?<![${L}])(${U})\\s*${NUM}(?!\\s*(?:${YEAR}|${MONTH}|%))`, 'giu'), (m) => +m[2] * scale(m[1]));
  take(new RegExp(`(?:${RS})\\s*${NUM}`, 'giu'), (m) => (+m[1] >= 1000 ? +m[1] / 1e5 : null));
  take(new RegExp(`${NUM}\\s*(?:/=|/-|${RS})`, 'giu'), (m) => (+m[1] >= 1000 ? +m[1] / 1e5 : null));
  take(/(?<![\d.])(\d{4,9})(?![\d.])/g, (m) => (+m[1] >= 5000 && !(+m[1] >= 2026 && +m[1] <= 2060) ? +m[1] / 1e5 : null));
  return out.sort((a, b) => a.at - b.at);
}

export function spans(t: string, today: Date): Found[] {
  const out: Found[] = [];
  const add = (at: number, end: number, value: number) => !out.some((o) => at < o.end && o.at < end) && value >= 0 && out.push({ at, end, value });
  for (const [u, k] of [[YEAR, 12], [MONTH, 1]] as const) {
    for (const m of t.matchAll(new RegExp(`(?<![${L}])(?:අවුරුදු|වසර|මාස)\\s*${NUM}`, 'giu'))) add(m.index, m.index + m[0].length, +m[1] * (m[0].startsWith('මාස') ? 1 : 12));
    for (const m of t.matchAll(new RegExp(`${NUM}\\s*(?:${u})(?![${L}])`, 'giu'))) add(m.index, m.index + m[0].length, +m[1] * k);
  }
  for (const m of t.matchAll(/next year|ලබන අවුරුද්ද[\p{L}\p{M}]*|ලබන වසර[\p{L}\p{M}]*|அடுத்த (?:ஆண்டு|வருட)[\p{L}\p{M}]*/giu)) add(m.index, m.index + m[0].length, 12);
  for (const m of t.matchAll(/(?<!\d)(20[2-6]\d)(?!\d)/g)) add(m.index, m.index + 4, Math.max(1, (+m[1] - today.getFullYear()) * 12 + 11 - today.getMonth()));
  return out.sort((a, b) => a.at - b.at);
}

const ROOMS: [RoomKind | 'upper', RegExp][] = [
  ['bathroom', /bath\s?rooms?|toilets?|wash\s?rooms?|නාන\s?කාමර[\p{L}\p{M}]*|වැසිකිළි[\p{L}\p{M}]*|බාත්රූම්[\p{L}\p{M}]*|குளியல்?\s?அறை[\p{L}\p{M}]*|குளியலறை[\p{L}\p{M}]*|கழிப்பறை[\p{L}\p{M}]*|கழிவறை[\p{L}\p{M}]*/giu],
  ['dining', /dining(?:\s?(?:rooms?|area))?|කෑම\s?කාමර[\p{L}\p{M}]*|சாப்பாட்டு\s?அறை[\p{L}\p{M}]*|உணவு\s?அறை[\p{L}\p{M}]*/giu],
  ['living', /living\s?rooms?|sitting\s?rooms?|\bhall\b|සාල[\p{L}\p{M}]*|විසිත්ත\s?කාමර[\p{L}\p{M}]*|வரவேற்பறை[\p{L}\p{M}]*|வரவேற்பு\s?அறை[\p{L}\p{M}]*|ஹால்[\p{L}\p{M}]*|கூடம்[\p{L}\p{M}]*/giu],
  ['kitchen', /kitchens?|කුස්සි[\p{L}\p{M}]*|මුළුතැන්\s?ගෙ[\p{L}\p{M}]*|சமையல்?\s?அறை[\p{L}\p{M}]*|சமையலறை[\p{L}\p{M}]*/giu],
  ['veranda', /verandah?s?|porch|ඉස්තෝප්පු[\p{L}\p{M}]*|වරාන්ඩා[\p{L}\p{M}]*|வராண்டா[\p{L}\p{M}]*|திண்ணை[\p{L}\p{M}]*/giu],
  ['store', /store\s?rooms?|ගබඩා[\p{L}\p{M}]*|களஞ்சிய[\p{L}\p{M}]*|சேமிப்பு\s?அறை[\p{L}\p{M}]*/giu],
  ['shop', /\bshops?\b|කඩ(?:ය|යක්|ේ|යකට|කාමර[\p{L}\p{M}]*)?(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])கடை[\p{L}\p{M}]*/giu],
  ['bedroom', /bed\s?rooms?|\brooms?\b|නිදන\s?කාමර[\p{L}\p{M}]*|කාමර[\p{L}\p{M}]*|படுக்கை\s?அறை[\p{L}\p{M}]*|படுக்கையறை[\p{L}\p{M}]*|(?<![\p{L}\p{M}])அறை[\p{L}\p{M}]*/giu],
  ['upper', /up\s?stairs|upper\s?(?:floor|storey|level)|second\s?(?:floor|storey)|(?:2|two)[\s-]stor(?:e?y|ied|eyed)|first floor|උඩ\s?(?:තට්ටු|මහල)[\p{L}\p{M}]*|උඩු\s?මහල[\p{L}\p{M}]*|උඩ(?![\p{L}\p{M}])|දෙමහල්|තට්ටු\s?(?:2|දෙක)[\p{L}\p{M}]*|மாடி[\p{L}\p{M}]*|மேல்\s?(?:தள|மாடி)[\p{L}\p{M}]*/giu],
];

interface Seen {
  kind: RoomKind | 'upper';
  at: number;
  end: number;
  count: number;
}

export function roomsIn(t: string): Seen[] {
  const out: Seen[] = [];
  for (const [kind, re] of ROOMS)
    for (const m of t.matchAll(re)) {
      if (out.some((o) => m.index < o.end && o.at < m.index + m[0].length)) continue;
      const before = t.slice(Math.max(0, m.index - 22), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 8);
      const lead = /(\d+)\s*(?:more|extra|small|big|large|other|new|වැඩි|කුඩා|மேலும்|சிறிய|பெரிய|கூடுதல்)?\s*$/iu.exec(before);
      // Sinhala usually puts the number after the noun: "කාමර 2ක්".
      const trail = /^[\u0D80-\u0DFF]/.test(m[0]) ? /^\s*(\d+)(?!\d*\s*(?:දෙනා|දෙනෙක්))/u.exec(after) : null;
      const n = lead && !/(?:අවුරුදු|මාස|වසර)\s*\d+\s*$/u.test(before) ? +lead[1] : trail ? +trail[1] : 1;
      out.push({ kind, at: m.index, end: m.index + m[0].length, count: Math.min(6, Math.max(1, n)) });
    }
  return out.sort((a, b) => a.at - b.at);
}

const PER_MONTH = /(?:a|per|each|every)\s*month|monthly|මසකට|මාසෙකට|මාසයකට|මාසෙට|මාසේකට|මාසික[\p{L}\p{M}]*|මාස්පතා|(?<!\d\s?)மாதம்|மாதத்திற்கு|மாதந்தோறும்|மாதாமாதம்|மாசம்|மாத(?:ச்)?\s?(?:சேமிப்பு|வருமான)[\p{L}\p{M}]*/iu;
const RENT = /\brent(?:al|ed|ing)?\b|කුලි[\p{L}\p{M}]*|குலி|வாடகை[\p{L}\p{M}]*/iu;
const MOVE = /mov(?:e|ing) in|live (?:in it|there)|settle|start living|පදිංචි[\p{L}\p{M}]*|ගෙට යන්න|ගෙවදින්න|ගෙදරට යන්න|குடியேற[\p{L}\p{M}]*|குடிபுக[\p{L}\p{M}]*|குடி\s?(?:போக|வர|புக|பெயர)[\p{L}\p{M}]*|வசிக்க/iu;
const BUILT = /already (?:built|have|has|finished|there)|have (?:built|finished)|is (?:built|finished|done)|හදලා (?:තියෙනවා|ඉවරයි|තිබෙනවා)|දැනටමත්|දැනට .{0,20}(?:තියෙනවා|හදලා)|ஏற்கனவே|கட்டி(?:விட்டோம்|யிருக்கிறோம்|முடித்துவிட்டோம்|யுள்ளோம்)/iu;

/** Splits into small clauses, without cutting numbers such as 1,500 or 0.9. */
export const clauses = (t: string) => t.split(/[.!?;\n]+(?=\s|$)|,(?!\d)|\s(?:and then|and|but|then|then,|also)\s|\s(?:සහ|හා|ඊට පස්සේ|ඒත්|නමුත්|පස්සේ)\s|\s(?:மற்றும்|பிறகு|ஆனால்|பின்னர்)\s/iu).map((s) => s.trim()).filter(Boolean);

export function readStory(text: string, today = new Date()): Story {
  const t = digits(text);
  const out: Story = { rooms: [] };
  const people =
    /(?:family|household) of\s*(\d+)/i.exec(t) ?? /(\d+)\s*(?:people|persons?|members|of us)/i.exec(t) ?? /we are\s*(\d+)\b(?!\s*(?:years|months))/i.exec(t) ??
    /(\d+)\s*(?:දෙනෙක්|දෙනා|දෙනෙකු|දෙනෙකුට|දෙනෙක|දෙනාට|දෙනෙකුගෙන්|පුද්ගලය)/u.exec(t) ?? /පවුලේ\s*(\d+)/u.exec(t) ?? /(\d+)\s*(?:பேர்|நபர்|உறுப்பினர்)/u.exec(t);
  if (people && +people[1] <= 20) out.people = +people[1];
  // "The two of us and two children"
  const couple = /අපි දෙන්න\p{L}*\p{M}*[\p{L}\p{M}]*\s+ළමයි?\s*(දෙන්න|\d)/u.exec(t) ?? /the two of us[^.]{0,12}(\d) (?:kids|children)/iu.exec(t);
  if (couple) out.people = 2 + (+couple[1] || 2);
  else if (!out.people && /දෙන්නෙක්|අපි දෙන්නා/u.test(t)) out.people = 2;

  const perch = /(\d+(?:\.\d+)?)\s*(?:perch(?:es)?|පර්චස්|பேர்ச்[\p{L}\p{M}]*|பர்ச்[\p{L}\p{M}]*)/iu.exec(t) ?? /(?:පර්චස්)\s*(\d+(?:\.\d+)?)/iu.exec(t);
  const dims = /(\d+(?:\.\d+)?)\s*(?:ft|feet|m|metres?|meters?|අඩි|மீட்டர்|அடி)?\s*(?:x|×|by|\*|ට)\s*(\d+(?:\.\d+)?)\s*(ft|feet|foot|m\b|metres?|meters?|අඩි|මීටර්|அடி|மீட்டர்)/iu.exec(t) ?? /(?:අඩි)\s*(\d+)\s*(?:x|×|ට)\s*(?:අඩි\s*)?(\d+)()/iu.exec(t);
  if (dims) {
    const k = /^m|මීටර්|மீட்டர்/iu.test(dims[3] ?? '') ? 1 : 0.3048;
    out.plot = { width: +(+dims[1] * k).toFixed(1), depth: +(+dims[2] * k).toFixed(1) };
  } else if (perch) out.plot = { perches: +perch[1] };

  const rooms: NonNullable<Story['rooms'][number]>[] = [];
  let carry: number | null = null;
  let upper = false;
  const parts = clauses(t);
  // "We have already built a kitchen and one bedroom": the second half of the sentence is built too.
  const done = t.split(/[.!?;\n]+(?=\s|$)/u).filter((q) => BUILT.test(q));
  for (let ci = 0; ci < parts.length; ci++) {
    const c = parts[ci];
    const cash = money(c);
    const when = spans(c, today).filter((s) => !cash.some((m) => s.at < m.end && m.at < s.end));
    const seen = roomsIn(c);
    const monthly = PER_MONTH.test(c);
    const nextMonthly = parts[ci + 1] && !money(parts[ci + 1]).length && PER_MONTH.test(parts[ci + 1]);
    for (const m of cash) {
      if (RENT.test(c) && (cash.length === 1 || m === cash.reduce((a, b) => (gap(c, RENT, b) < gap(c, RENT, a) ? b : a)))) out.rent ??= m.value;
      else if (cash.length > 1 ? monthly && m === cash.reduce((a, b) => (gap(c, PER_MONTH, b) < gap(c, PER_MONTH, a) ? b : a)) : monthly || nextMonthly) out.monthly ??= m.value;
      else out.savings ??= m.value;
    }
    const span = when[0]?.value;
    if (span !== undefined && MOVE.test(c)) out.moveIn ??= span;
    const built = BUILT.test(c) || (span === undefined && !cash.length && done.some((q) => q.includes(c)));
    if (seen.some((s) => s.kind === 'upper')) upper = true;
    else if (seen.length && span !== undefined) upper = false;
    const real = seen.filter((s) => s.kind !== 'upper');
    for (const s of real) {
      const near = when.length > 1 ? when.reduce((a, b) => (Math.abs(b.at - s.at) < Math.abs(a.at - s.at) ? b : a)).value : span;
      const isUp = seen.some((q) => q.kind === 'upper') || (upper && span === undefined && ci > 0 && !!seen.length && false);
      rooms.push({ kind: s.kind as RoomKind, count: s.count, floor: isUp ? 1 : 0, due: near ?? null, built: built || null });
    }
    // "Two years later we want a room upstairs": the date can be in the clause before or after the room.
    if (!real.length && span !== undefined && !MOVE.test(c) && !cash.length) carry = span;
    else if (real.length) {
      if (carry !== null) for (const r of rooms.slice(-real.length)) r.due ??= carry;
      carry = null;
    }
    if (!real.length && seen.length) {
      // Only "upstairs" was said, so it belongs to the rooms just mentioned, or it means one bedroom.
      const last = parts[ci - 1] ? roomsIn(parts[ci - 1]).filter((s) => s.kind !== 'upper').length : 0;
      if (last && !/floor|තට්ටු|මහල|தள|மாடி/iu.test(c)) rooms.slice(-last).forEach((r) => (r.floor = 1));
      else rooms.push({ kind: 'bedroom', count: 1, floor: 1, due: span ?? null, built: null });
    }
  }
  // "A bathroom and a bedroom in 10 months": one date for every room in the sentence.
  for (const q of t.split(/[.!?;\n]+(?=\s|$)/u)) {
    const dates = spans(q, today).filter((d) => !money(q).some((m) => d.at < m.end && m.at < d.end));
    if (dates.length !== 1 || MOVE.test(q) || BUILT.test(q)) continue;
    const kinds = roomsIn(q).map((r) => r.kind);
    for (const r of rooms) if (r.due === null && !r.built && kinds.includes(r.kind) && !roomsIn(t.replace(q, ' ')).some((o) => o.kind === r.kind)) r.due = dates[0].value;
  }
  // The same room said twice without anything new is one room, not two.
  for (const r of rooms) {
    const twin = out.rooms.find((q) => q.kind === r.kind && q.floor === r.floor && (q.due ?? null) === (r.due ?? null) && !!q.built === !!r.built);
    if (twin) twin.count = Math.max(twin.count, r.count);
    else out.rooms.push(r);
  }
  if (out.moveIn == null) {
    const first = parts.map((c) => (roomsIn(c).length ? null : (spans(c, today)[0]?.value ?? null))).find((v) => v !== null);
    if (first && /house|home|build|ගෙ[\p{L}\p{M}]*|ගේ|நிவாச|வீடு|வீட்டை|கட்ட/iu.test(t)) out.moveIn = first;
  }
  return out;
}

function gap(c: string, re: RegExp, m: Found): number {
  const k = re.exec(c);
  return k ? Math.min(Math.abs(k.index - m.end), Math.abs(m.at - (k.index + k[0].length))) : 1e9;
}

const LESS = /\bless\b|lower|lost|short|reduc|decreas|cut|drop|fewer|අඩු[\p{L}\p{M}]*|නැති වුණා|குறை[\p{L}\p{M}]*|குறைவ[\p{L}\p{M}]*/iu;
const MORE = /\bmore\b|extra|increas|higher|another|additional|got a|bonus|වැඩි[\p{L}\p{M}]*|වැඩිපුර|තව|අමතර|அதிக[\p{L}\p{M}]*|கூடுத[\p{L}\p{M}]*|மேலும்|இன்னும்/iu;
const EARLIER = /earlier|sooner|before that|ඉක්මනින්|කලින්|முன்ன[\p{L}\p{M}]*|முன்பு|முன்கூட்டி/iu;
const LATER = /later|delay|postpone|wait|පරක්කු|පස්සට|කල් ?දා|පසුව|தாமத[\p{L}\p{M}]*|தள்ளி/iu;
export const REMOVE = /don'?t need|do not need|remove|cancel|without|no longer|skip|leave out|එපා|අවශ්‍ය නෑ|අවශ්‍ය නැහැ|ඕනෙ නෑ|ඕන නෑ|வேண்டாம்|தேவையில்லை|நீக்க[\p{L}\p{M}]*/iu;
export const ARRIVE = /(?:mother|father|parents?|grand\w+|brother|sister|aunt|uncle|baby|child|son|daughter|in-?laws?)\b.{0,40}(?:mov|com|liv|join|born|expect|stay)|(?:having|expecting) (?:a|another) (?:baby|child)|(?:අම්මා|තාත්තා|ආච්චි|සීයා|දෙමාපිය|නංගි|මල්ලි|අක්කා|අයියා|නැන්දා|මාමා|දරුව|බබෙක්|ළමය)[\p{L}\p{M}\s\d\u200d]{0,40}(?:එනවා|එන්න|ලැබෙන|ඉන්න|පදිංචි)|(?:அம்மா|அப்பா|பாட்டி|தாத்தா|பெற்றோர்|குழந்தை|தம்பி|தங்கை|அக்கா|அண்ணா)[\p{L}\p{M}\s\d]{0,40}(?:வர|வருகிற|பிறக்க|தங்க|வசிக்க|குடி)/iu;

export interface PartInfo {
  id: string;
  kind: RoomKind | 'slab';
  floor: 0 | 1;
  due: number;
  built?: boolean;
}

/** Turns one "What if?" message into changes. */
export function readChange(text: string, parts: PartInfo[], moveIn: number, today = new Date()): Change[] {
  const t = digits(text);
  const out: Change[] = [];
  const cash = money(t);
  const when = spans(t, today).filter((s) => !cash.some((m) => s.at < m.end && m.at < s.end));
  for (const m of cash) {
    const field = RENT.test(t) && (cash.length === 1 || gap(t, RENT, m) < 25) ? 'rent' : PER_MONTH.test(t) && (cash.length === 1 || gap(t, PER_MONTH, m) < 25) ? 'monthly' : 'savings';
    const near = t.slice(Math.max(0, m.at - 45), m.end + 32);
    const sign = LESS.test(near) ? -1 : MORE.test(near) ? 1 : 0;
    const to = /\b(?:only|now|to|just|is|are)\b[^.]{0,12}$/i.test(t.slice(0, m.at)) && !/by\s*(?:rs\.?)?\s*$/i.test(t.slice(0, m.at)) && !/^\s*(?:less|more)/i.test(t.slice(m.end));
    out.push({ type: 'money', field, op: sign && !to ? 'add' : 'set', value: +(sign && !to ? sign * m.value : m.value).toFixed(3) });
  }
  const seen = roomsIn(t);
  const upstairs = seen.some((s) => s.kind === 'upper');
  const real = seen.filter((s) => s.kind !== 'upper');
  const span = when[0]?.value;
  const todo = (k: RoomKind | 'slab', floor?: number) => parts.filter((p) => !p.built && p.kind === k && (floor === undefined || p.floor === floor)).sort((a, b) => a.due - b.due);
  const drop = REMOVE.test(t);
  const named = (k: RoomKind, at: number, end: number): PartInfo | undefined => {
    // "Bedroom 2" means the second bedroom. Otherwise it is the next one that is not needed on moving in.
    const all = parts.filter((p) => p.kind === k);
    const n = /^\s*(?:no\.?\s*)?(\d)(?!\d|\s*(?:years?|months?|lakh|අවුරු|මාස|ක්))/iu.exec(t.slice(end));
    if (n && all[+n[1] - 1]) return all[+n[1] - 1];
    void at;
    const list = todo(k, upstairs ? 1 : undefined);
    return drop ? list.at(-1) : (list.find((p) => p.due > moveIn) ?? list[0]);
  };
  if (drop) {
    for (const s of real) {
      const p = named(s.kind as RoomKind, s.at, s.end);
      if (p) out.push({ type: 'removeRoom', part: p.id });
    }
    if (!real.length && upstairs) for (const p of parts.filter((q) => q.floor === 1 && !q.built)) out.push({ type: 'removeRoom', part: p.id });
    return out;
  }
  const shift = EARLIER.test(t) ? -1 : LATER.test(t) ? 1 : 0;
  if (ARRIVE.test(t)) {
    out.push({ type: 'people', op: 'add', value: /parents|දෙමාපිය|பெற்றோர்/iu.test(t) ? 2 : 1 });
    const next = todo('bedroom').find((p) => p.due > moveIn);
    const due = span ?? Math.min(12, next?.due ?? 12);
    if (next) out.push({ type: 'due', part: next.id, op: 'set', value: Math.max(due, 1) });
    else if (!real.length) out.push({ type: 'addRoom', kind: 'bedroom', floor: 0, due });
    return dedupe(out);
  }
  // "6 months earlier" moves the date. "In 6 months" sets it.
  const tail = when[0] ? t.slice(when[0].end, when[0].end + 16) : '';
  const moves = shift !== 0 && (EARLIER.test(tail) || LATER.test(tail) || !/\b(?:in|by|within)\s*$/i.test(t.slice(0, when[0]?.at ?? 0)));
  if (MOVE.test(t) && span !== undefined) out.push({ type: 'moveIn', op: moves ? 'add' : 'set', value: moves ? shift * span : span });
  else if (real.length) {
    const adding = /\b(?:add|another|new|extra|build a|also want|want a|need a)\b|තව|අලුත්|එකතු|ඕන|ඕනෑ|சேர்க்க|புதிய|இன்னொரு|வேண்டும்/iu.test(t);
    for (const s of real) {
      const p = named(s.kind as RoomKind, s.at, s.end);
      const later = todo(s.kind as RoomKind).some((q) => q.due > moveIn);
      if (adding && !(p && later && !/another|extra|\bnew\b|\badd\b|තව|අලුත්|එකතු|சேர்க்க|புதிய|இன்னொரு/iu.test(t)))
        out.push({ type: 'addRoom', kind: s.kind as RoomKind, floor: upstairs ? 1 : 0, due: span ?? moveIn + 36 });
      else if (p && span !== undefined) out.push({ type: 'due', part: p.id, op: moves ? 'add' : 'set', value: moves ? shift * span : span });
    }
  } else if (span !== undefined && !cash.length) out.push({ type: 'moveIn', op: moves ? 'add' : 'set', value: moves ? shift * span : span });
  const who = /(?:we are now|now|family of)\s*(\d+)\s*(?:people|of us)?/i.exec(t) ?? /(\d+)\s*(?:people|දෙනෙක්|දෙනා|பேர்)/iu.exec(t);
  if (who && !cash.length && +who[1] <= 20) out.push({ type: 'people', op: 'set', value: +who[1] });
  return dedupe(out);
}

const dedupe = (c: Change[]) => c.filter((x, i) => c.findIndex((y) => JSON.stringify(x) === JSON.stringify(y)) === i);
