import type { Room, Style } from '../house/types';
import { SLAB_ID } from '../house/types';
import { ARRIVE, clauses, digits, money, type PartInfo, readChange, REMOVE, roomsIn, spans } from './read';
import type { Command } from './schema';

/**
 * The assistant's ears. It turns a typed or spoken sentence in English, Sinhala or Tamil into things the site can do.
 * It runs on the device with rules, so it is instant, free and private. A language model is asked only when the rules
 * understand nothing, and it can only answer with the same commands.
 */
export interface Home {
  rooms: Pick<Room, 'id' | 'kind' | 'floor' | 'name'>[];
  parts: PartInfo[];
  moveIn: number;
}

const W = '[\\p{L}\\p{M}\\u200d]*';
const re = (s: string) => new RegExp(s.replace(/~/g, W), 'iu');

const IS = {
  big: re('\\b(?:bigger|larger|wider|longer|deeper|enlarge|increase|expand|extend|widen|grow|more space)\\b|ලොකු|විශාල|පළල් කර|දිග කර|වැඩි කර|பெரி~|பெருசு~|அகலமா~|நீளமா~|அதிகரி~'),
  small: re('\\b(?:smaller|shorter|narrower|shrink|reduce|decrease|less space)\\b|පොඩි|කුඩා|අඩු කර|හීන්|சிறி~|சின்ன~|குறை~|குறுக~'),
  long: re('\\b(?:long|longer|deep|deeper|depth|length)\\b|දිග|ගැඹුර|நீள~|ஆழ~'),
  wide: re('\\b(?:wide|wider|width|widen|narrower)\\b|පළල|அகல~'),
  move: re('\\b(?:move|shift|put|place|bring|push|relocate)\\b|ගෙනය~|ගෙනිය~|ගෙනෙ~|ගේන්න|මාරු|තියන්න|දාන්න|நகர்~|மாற்ற~|வை(?![\\p{L}\\p{M}])|வைக்க~|கொண்டு'),
  swap: re('\\b(?:swap|switch|exchange|trade)\\b|මාරු කර|එකිනෙක|இடம் ?மாற்ற~|மாற்ற~|பரிமாற~'),
  go: re("\\b(?:go|goto|take me|bring me|show me|let me see|see|look at|enter|visit|inside)\\b|යන්න|යමු|එක්ක|පෙන්ව|බලන්න|ඇතුළ|செல்ல~|போ(?![\\p{L}\\p{M}])|போக~|போங்க~|காட்ட~|காண்பி~|பார்க்க~|உள்ளே|அழைத்து~"),
  walk: re('\\bwalk\\b|\\bstroll\\b|\\binside view\\b|ඇවිදි~|ඇවිද~|நட(?:க்க|ந்து|ப்ப|வுங்|ங்க)~'),
  tour: re('\\btour\\b|show me around|walk me through|guide|සංචාර~|වටේ? ?පෙන්ව~|வட்டமிட~|சுற்றி ?க்?காட்ட~|சுற்றுலா'),
  above: re("from above|\\bbird'?s?\\b|\\b3d\\b|\\bouts?ide view\\b|from the sky|\\baerial\\b|zoom out|උඩින් (?:පෙන්ව|බල)~|උඩ සිට|ඉහළින්|ත්‍රිමාණ|மேலிருந்து|மேலே இருந்து|முப்பரிமாண~"),
  plan: re('\\b2d\\b|floor ?plan|\\bthe plan\\b|\\bdrawing\\b|බිම් සැලැස්ම|සැලැස්ම පෙන්ව|தரைத் ?திட்ட~|வரைபட~'),
  left: re('\\bleft\\b|වම~|இட(?:து|ப்பு)~'),
  right: re('\\bright\\b|දකුණ~|வல(?:து|ப்பு)~'),
  front: re('\\bfront\\b|\\broad side\\b|towards? the road|ඉස්සර~|ඉදිරි~|පාර පැත්ත~|முன்(?:னால்|புற|பக்க|னுக்கு)~|முன்(?![\\p{L}\\p{M}])|சாலைப்? ?பக்க~'),
  back: re('\\bback\\b|\\brear\\b|\\bbehind\\b|පිටිපස්~|පිටුපස~|பின்(?:னால்|புற|பக்க|னுக்கு)~|பின்(?![\\p{L}\\p{M}])'),
  undo: re('\\bundo\\b|\\brevert\\b|put it back|cancel that|change it back|කලින් තිබුණ විදිහ|ආපහු හරව|අවලංගු කර|செயல்தவிர்~|முன்பு இருந்தபடி|ரத்து செய்~'),
  better: re('\\b(?:improve|better|optimi[sz]e|perfect|upgrade|best (?:version|design|layout)|suggest)\\b|වැඩි ?දියුණු|හොඳ කර|හොඳම|තව හොඳ|மேம்படுத்த~|சிறப்பா~|சிறந்த~|நன்றாக்க~'),
  light: re('\\b(?:day ?light|sun ?light|light|lighter|brighter|bright|brightest|dark|darker|darkest|sunny)\\b|ආලෝක~|එළිය~|හිරු එළි~|අඳුරු~|வெளிச்ச~|ஒளி~|இருட்ட~|இருள~'),
  air: re('\\b(?:breeze|breezy|air|airy|airflow|ventilation|cool|cooler|coolest|wind|windy|hot|hotter|hottest|heat)\\b|හුළං~|හුළඟ~|වාතාශ්‍ර~|සිසිල්~|රස්න~|உஷ්ண~|காற்ற~|குளிர்~|குளுமை~|வெப்ப~|சூடா~'),
  privacy: re('\\b(?:privacy|private)\\b|පෞද්ගලික~|පුද්ගලික~|தனியுரிம~|தனிமை~|அந்தரங்க~'),
  cheap: re('\\b(?:cheap|cheaper|cheapest|save money|lower (?:the )?cost|less money|cost less|reduce (?:the )?(?:cost|price))\\b|ලාභ~|වියදම අඩු|මුදල් ඉතිරි|மலிவ~|செலவை? ?குறை~|பணத்தை சேமி~'),
  cost: re('\\b(?:cost|costs|price|how much|expensive|budget|total)\\b|කීයද|කීයක්|කොච්චර|ගාණ|ගණන|වියදම~|මිල~|මුළු~|செலவ~|விலை~|எவ்வளவு|மொத்த~'),
  when: re('\\bwhen\\b|how (?:long|soon)|\\bdate\\b|කවදා~|කොච්චර කල්|எப்போ~|எப்பொழுது|எவ்வளவு கால~'),
  size: re('\\b(?:how big|size|area|square|dimensions|how large|how wide)\\b|ප්‍රමාණය|වර්ග|கொள்ளளவு|அளவு(?!க்கு)|பரப்ப~'),
  most: re('\\b(?:brightest|best|coolest|airiest|biggest)\\b|වැඩිම|හොඳම|அதிக~|மிகவும்? ?நல்ல'),
  least: re('\\b(?:darkest|worst|hottest|least)\\b|අඩුම|අඳුරුම|නරකම|மிகவும்? ?(?:இருட்ட|குறை|மோச)~|குறைந்த~'),
  safe: re('\\b(?:safe|strong enough|strength|collapse|approved?|legal|earthquake)\\b|ආරක්ෂිත~|ශක්තිමත්~|අනුමත~|பாதுகாப்ப~|உறுதியா~|அனுமதி~|அங்கீகார~'),
  asks: re("\\?|^\\s*(?:what|how|when|which|why|is|are|does|do|can|will|where|who|tell me)\\b|ද\\s*$|ද\\?|කීය|මොක~|කොහොම~|කවද~|කුමක්|මොන|எவ்வளவு|எப்போ~|எப்படி|என்ன|எந்த|ஏன்|ஆ\\s*$|உள்ளதா|முடியுமா"),
  help: re('\\bhelp\\b|what can you do|what can i (?:say|ask)|මොනවද (?:කරන්න|පුළුවන්)|උදව්~|உதவி~|என்ன செய்ய முடியும்'),
  night: re('\\b(?:night|dark outside|lights? on)\\b|රෑ|රාත්‍රි~|இரவ~|ராத்திரி'),
  evening: re('\\b(?:evening|sunset|dusk|golden hour)\\b|හවස|සවස|හැන්දෑ~|மாலை~|சாயங்கால~|அந்தி~'),
  noon: re('\\b(?:noon|midday|mid-day|daytime|day time)\\b|දවල්|මධ්‍යාහ්න~|මද්දහන|மதிய~|நண்பகல்|பகல~'),
  morning: re('\\b(?:morning|sunrise|dawn)\\b|උදේ~|උදෑසන|உதயம்|காலை~'),
  stage: re('\\bstages?\\b|\\bphases?\\b|අදියර~|கட்ட(?:ம்|த்த)~|நிலை(?![\\p{L}\\p{M}])'),
  next: re('\\bnext\\b|ඊළඟ|ඊලඟ|அடுத்த~'),
  previous: re('\\b(?:previous|last one|before|go back)\\b|කලින්|පෙර|முந்தைய~'),
  finished: re('\\b(?:finished|final|complete|completed|full) (?:house|home|stage|version)?|\\blast stage\\b|සම්පූර්ණ~|අවසාන~|හදලා ඉවර~|முழு(?:மை|~)|இறுதி~|முடிந்த~'),
  first: re('\\bfirst stage\\b|පළමු අදියර|පළවෙනි අදියර|முதல் ?கட்ட~'),
  roof: re('\\broof\\b|වහල~|கூரை~'),
  names: re('\\b(?:room )?(?:names|labels)\\b|කාමරවල නම්|නම් පෙන්ව~|(?:அறை(?:களின்)? )?பெயர்~'),
  around: re('\\b(?:neighbou?r~|street|surroundings|around the house|road)\\b|අසල්වැසි~|වටපිට~|පාර~|அயல~|சுற்றுப்புற~|தெரு~|சாலை~'),
  hide: re("\\b(?:hide|remove|without|off|take off|no|don'?t show|open)\\b|අයින්|හංග~|නැතුව|නැතිව|එපා|මறை~|மறை~|நீக்க~|இல்லாமல்|எடுத்து"),
  // Colours and things that can have one.
  paint: re('\\b(?:paint|colou?r|walls?|make it look|style|look|theme|floors?|roof|sofa|cushions?|tiles?|furniture)\\b|පාට~|තීන්ත~|බිත්ති~|බිම(?![\\p{L}\\p{M}])|පොළොව~|වහල~|සෝෆා~|විලාස~|ටයිල්~|நிற~|வண்ண~|சுவர்~|சுவற்ற~|தரை~|கூரை~|சோபா~|பாணி~|ஓடு~'),
  wallsIn: re('inside walls?|walls? inside|interior|indoor|ඇතුළ~ බිත්ති~|ඇතුල~|உள்(?:ளே|புற|சுவர்)~'),
  floor: re('\\bfloors?\\b|\\btiles?\\b|බිම(?![\\p{L}\\p{M}])|පොළොව~|ටයිල්~|தரை(?!த்)~'),
  sofa: re('\\b(?:sofa|cushions?|furniture|fabrics?|curtains?)\\b|සෝෆා~|ගෘහ භාණ්ඩ|ලී බඩු|சோபா~|தளபாட~|துணி~'),
};

const COLOUR: [string, RegExp][] = [
  ['white', re('\\bwhite\\b|සුදු~|வெள்ளை~')], ['blue', re('\\bblue\\b|නිල්~|நீல~')], ['green', re('\\bgreen\\b|\\bsage\\b|\\bolive\\b|කොළ(?: පාට)?~|பச்சை~')],
  ['terracotta', re('\\bterracotta\\b|\\borange\\b|\\bbrick\\b|තැඹිලි~|ගඩොල්~|செங்கல்~|ஆரஞ்சு~')], ['red', re('\\bred\\b|රතු~|சிவப்ப?~')], ['yellow', re('\\byellow\\b|\\bsand\\b|\\bochre\\b|\\bgold(?:en)?\\b|කහ~|மஞ்சள்~')],
  ['pink', re('\\b(?:pink|rose|blush)\\b|රෝස~|இளஞ்சிவப்ப?~|ரோஸ்~')], ['black', re('\\b(?:black|charcoal|dark grey|dark gray)\\b|කළු~|கருப்ப?~')], ['grey', re('\\b(?:gr[ea]y|silver|stone)\\b|අළු~|රිදී~|சாம்பல்~|வெள்ளி~')],
  ['cream', re('\\b(?:cream|beige|ivory|warm)\\b|ක්‍රීම්~|கிரீம்~|மிதமான')], ['wood', re('\\b(?:wood|wooden|timber|oak)\\b|ලී~|දැව~|மர(?:ம்|த்|~)')], ['terrazzo', re('\\bterrazzo\\b|ටෙරාසෝ~|டெராசோ~')], ['cement', re('\\b(?:cement|concrete|polished)\\b|සිමෙන්ති~|சிமெ~|சிமெந்து~')], ['clay', re('\\b(?:clay|calicut)\\b|උළු~|ஓடு~')], ['tile', re('\\btiles?\\b|\\btiled\\b|ටයිල්~|டைல்~')],
];
const ON: Record<keyof Style, Record<string, string>> = {
  walls: { white: 'white', blue: 'sky', green: 'sage', terracotta: 'terracotta', red: 'terracotta', yellow: 'sand', pink: 'rose', grey: 'grey', black: 'grey', cream: 'cream' },
  roof: { terracotta: 'clay', red: 'clay', clay: 'clay', tile: 'clay', green: 'green', black: 'charcoal', grey: 'silver', white: 'silver' },
  floor: { red: 'red', terracotta: 'red', wood: 'wood', terrazzo: 'terrazzo', cement: 'cement', grey: 'cement', white: 'tile', tile: 'tile' },
  inside: { white: 'white', yellow: 'warm', cream: 'warm', green: 'sage', blue: 'sky', pink: 'blush', red: 'blush', terracotta: 'blush' },
  fabric: { green: 'olive', yellow: 'ochre', blue: 'indigo', red: 'terracotta', terracotta: 'terracotta', pink: 'terracotta', grey: 'stone', black: 'stone' },
};

/** Whole looks that belong together. Every one is named on the style panel too. */
export const PRESETS: { id: 'heritage' | 'coast' | 'garden' | 'modern' | 'sunny'; style: Partial<Style>; say: RegExp }[] = [
  { id: 'heritage', style: { walls: 'white', roof: 'clay', floor: 'red', inside: 'warm', fabric: 'ochre' }, say: re('\\b(?:heritage|traditional|walauwa|walawwa|colonial|old|antique|classic|village|vintage|kandyan)\\b|වලව්~|වලව්ව~|පැරණි~|පාරම්පරික~|ගැමි~|சம்பிரதாய~|பாரம்பரிய~|பழைய~|பழமை~') },
  { id: 'coast', style: { walls: 'sky', roof: 'silver', floor: 'terrazzo', inside: 'white', fabric: 'indigo' }, say: re('\\b(?:coast(?:al)?|beach|sea|seaside|ocean|surf|fresh)\\b|මුහුද~|වෙරළ~|கடல்~|கடற்கரை~') },
  { id: 'garden', style: { walls: 'sage', roof: 'green', floor: 'wood', inside: 'white', fabric: 'olive' }, say: re('\\b(?:garden|natural|nature|forest|jungle|tropical|earthy|calm|peaceful|green home)\\b|ගෙවතු~|වත්ත~|ස්වාභාවික~|සන්සුන්~|தோட்ட~|இயற்கை~|அமைதி~') },
  { id: 'modern', style: { walls: 'grey', roof: 'charcoal', floor: 'tile', inside: 'white', fabric: 'stone' }, say: re('\\b(?:modern|minimal(?:ist)?|contemporary|sleek|urban|luxury|luxurious|city)\\b|නවීන~|නූතන~|සුඛෝපභෝගී~|நவீன~|ஆடம்பர~') },
  { id: 'sunny', style: { walls: 'sand', roof: 'clay', floor: 'terrazzo', inside: 'warm', fabric: 'terracotta' }, say: re('\\b(?:sunny|warm|cosy|cozy|happy|cheerful|colou?rful)\\b|උණුසුම්~|සතුටු~|වර්ණවත්~|வெதுவெதுப்பா~|மகிழ்ச்சி~|வண்ணமய~') },
];

/** Colours and materials meant by a sentence. */
export function readStyle(t: string): Partial<Style> | null {
  const colours = COLOUR.flatMap(([c, r]) => { const m = r.exec(t); return m ? [{ c, at: m.index }] : []; });
  const things: { k: keyof Style; at: number }[] = [];
  const add = (k: keyof Style, r: RegExp) => { const m = r.exec(t); if (m) things.push({ k, at: m.index }); };
  add('inside', IS.wallsIn);
  add('roof', IS.roof);
  add('floor', IS.floor);
  add('fabric', IS.sofa);
  const walls = re('\\b(?:walls?|house|home|outside|exterior)\\b|බිත්ති~|ගෙදර|ගේ(?![\\p{L}\\p{M}])|නිවස~|පිටත~|சுவர்~|சுவற்ற~|வீட்ட~|வீடு~|வெளி~').exec(t);
  if (walls && !IS.wallsIn.test(t)) things.push({ k: 'walls', at: walls.index });
  const out: Partial<Style> = {};
  // Each colour belongs to the nearest thing that can have it.
  for (const { c, at } of colours) {
    const near = things.filter((q) => ON[q.k][c] && !(q.k in out)).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (near) Object.assign(out, { [near.k]: ON[near.k][c] });
  }
  if (Object.keys(out).length) return out;
  const look = PRESETS.find((p) => p.say.test(t));
  if (look) return look.style;
  const [only] = colours;
  return only && !things.length && ON.walls[only.c] ? { walls: ON.walls[only.c] as Style['walls'] } : null;
}

/** Metres said in a sentence. Feet are turned into metres. */
function metres(t: string): number[] {
  const out: number[] = [];
  const unit = '(?:(m|metres?|meters?|මීටර්~|மீட்டர்~|மீ)|(ft|feet|foot|අඩි~|அடி~))(?![\\p{L}\\p{M}])';
  for (const m of t.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit}`.replace(/~/g, W), 'giu'))) out.push(+m[1] * (m[3] ? 0.3048 : 1));
  if (!out.length) for (const m of t.matchAll(new RegExp(`(?:(මීටර්~)|(අඩි~))\\s*(\\d+(?:\\.\\d+)?)`.replace(/~/g, W), 'giu'))) out.push(+m[3] * (m[2] ? 0.3048 : 1));
  return out;
}

const HOURS: [RegExp, number][] = [[IS.night, 20], [IS.evening, 18.5], [IS.noon, 12], [IS.morning, 8]];
function hourIn(t: string): number | null {
  const m = /(?<![\d.])(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|o'?clock)/i.exec(t) ?? /(?:පැය|වෙලාව)\s*(\d{1,2})(?:[:.](\d{2}))?()/u.exec(t);
  if (m) {
    let h = +m[1] + (m[2] ? +m[2] / 60 : 0);
    if (/^p/i.test(m[3] ?? '') && h < 12) h += 12;
    else if (!/^a/i.test(m[3] ?? '') && h < 6) h += 12;
    return Math.max(6, Math.min(20, Math.round(h * 2) / 2));
  }
  return HOURS.find(([r]) => r.test(t))?.[1] ?? null;
}

export function readCommand(text: string, home: Home, today = new Date()): Command[] {
  const whole = digits(text.trim());
  if (!whole) return [];
  const { rooms } = home;
  let last: string | null = null;
  /** Rooms named in a sentence, in order. */
  const named = (t: string): string[] => {
    const out: { id: string; at: number }[] = [];
    for (const r of rooms) {
      const n = r.name?.trim().toLowerCase();
      const at = n && n.length > 2 ? t.toLowerCase().indexOf(n) : -1;
      if (at >= 0) out.push({ id: r.id, at });
    }
    const seen = roomsIn(t);
    const up = seen.some((s) => s.kind === 'upper');
    for (const s of seen) {
      if (s.kind === 'upper' || out.some((o) => o.at >= s.at - 3 && o.at < s.end)) continue;
      const all = rooms.filter((r) => r.kind === s.kind);
      const list = up && all.some((r) => r.floor) ? all.filter((r) => r.floor) : all;
      const n = /^\s*(?:no\.?\s*|number\s*)?(\d)(?!\d|\s*(?:m\b|met|ft|feet|years?|months?|lakh|by\b|x\b|අවුරු|මාස|මීට|අඩි|මී|மீ|அடி|மாத|ஆண்))/iu.exec(t.slice(s.end));
      const r = (n && (list[+n[1] - 1] ?? null)) || (n ? null : list[0]);
      if (r) out.push({ id: r.id, at: s.at });
    }
    if (!seen.some((s) => s.kind !== 'upper') && up && !out.length) {
      const r = rooms.find((q) => q.floor === 1);
      if (r) out.push({ id: r.id, at: 0 });
    }
    return [...new Set(out.sort((a, b) => a.at - b.at).map((o) => o.id))];
  };
  const change = (t: string): Command[] => readChange(t, home.parts, home.moveIn, today).map((c) => ({ do: 'change', change: c }));

  // Money, dates and people always belong to the plan.
  const cash = money(whole);
  if ((cash.length && !IS.asks.test(whole)) || ARRIVE.test(whole)) return change(whole);

  const pair = IS.swap.test(whole) ? named(whole) : [];
  if (pair.length === 2) return [{ do: 'swap', room: pair[0], with: pair[1] }];

  const one = (t: string): Command[] => {
    const ids = named(t);
    const it = /\b(?:it|this room|that room|here)\b|ඒක|මේක|එතන|மේක|அதை|இதை|அது/iu.test(t);
    const room = ids[0] ?? (it ? last : null);
    const asks = IS.asks.test(t);
    if (IS.undo.test(t)) return [{ do: 'undo' }];
    if (IS.help.test(t)) return [{ do: 'answer', about: 'help' }];
    // Questions.
    if (asks && !/^\s*(?:can|could|will|would) you\b/i.test(t)) {
      if (IS.safe.test(t)) return [{ do: 'answer', about: 'safe' }];
      if (IS.light.test(t) || IS.air.test(t)) {
        if (room && !/which|මොන|කුමන|எந்த/iu.test(t) && !((IS.least.test(t) || IS.most.test(t)) && !/\d/.test(t))) return [{ do: 'answer', about: IS.light.test(t) ? 'light' : 'air', room }];
        return [{ do: 'answer', about: IS.least.test(t) || /dark|hot|අඳුරු|රස්න|இருட்ட|வெப்ப|சூடா/iu.test(t) ? 'worst' : IS.most.test(t) || /which|මොන|කුමන|எந்த/iu.test(t) ? 'best' : IS.light.test(t) ? 'light' : 'air' }];
      }
      if (IS.privacy.test(t)) return [{ do: 'answer', about: 'privacy' }];
      if (IS.when.test(t)) return [{ do: 'answer', about: /finish|complete|done|ඉවර|සම්පූර්ණ|අවසන්|முடி/iu.test(t) ? 'finish' : 'moveIn', ...(room ? { room } : {}) }];
      if (IS.size.test(t)) return [{ do: 'answer', about: 'size', ...(room ? { room } : {}) }];
      if (IS.cost.test(t)) return [room ? { do: 'answer', about: 'cost', room } : { do: 'answer', about: 'total' }];
      if (IS.stage.test(t)) return [{ do: 'answer', about: 'stages' }];
    }
    // Making a design better comes before single changes: "make it cooler", "more light in the house".
    const goal = IS.cheap.test(t) ? 'cost' : IS.privacy.test(t) ? 'privacy' : IS.air.test(t) ? 'air' : IS.light.test(t) && !IS.night.test(t) ? 'light' : null;
    const wants = /\bmore\b|\bmake\b|\bget\b|\bneed\b|\bwant\b|වැඩි|ඕන|අවශ්‍ය|කරන්න|அதிக|வேண்டும்|செய்/iu.test(t);
    if (IS.better.test(t) && !(IS.paint.test(t) && readStyle(t))) return [{ do: 'improve', goal: goal ?? 'all' }];
    if (goal && wants && !(IS.big.test(t) && room)) return [{ do: 'improve', goal }];
    // Colours and materials.
    const styleWord = /\b(?:style|look|theme|feel|vibe|paint|colou?r)\b|විලාස|පාට|තීන්ත|පෙනුම|பாணி|நிற|வண்ண|தோற்ற/iu.test(t);
    if (IS.paint.test(t) || styleWord) {
      const style = readStyle(t);
      if (style && !(IS.roof.test(t) && IS.hide.test(t) && !COLOUR.some(([, r]) => r.test(t)))) return [{ do: 'style', style }];
    }
    // What to show.
    if (IS.roof.test(t)) return [{ do: 'show', what: 'roof', on: !IS.hide.test(t) }];
    if (IS.names.test(t)) return [{ do: 'show', what: 'names', on: !IS.hide.test(t) }];
    if (IS.stage.test(t) || (IS.finished.test(t) && !room)) {
      const n = /(?:stages?|phases?|අදියර|கட்டம்?)\s*(\d+)/iu.exec(t) ?? /(\d+)\s*(?:st|nd|rd|th|වන|වෙනි|ஆம்|வது)?\s*(?:stage|phase|අදියර|கட்ட)/iu.exec(t);
      return [{ do: 'stage', stage: n ? Math.max(1, +n[1]) : IS.next.test(t) ? 'next' : IS.first.test(t) ? 'first' : IS.finished.test(t) ? 'last' : IS.previous.test(t) ? 'back' : 'next' }];
    }
    const size = metres(t);
    const both = /(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?|ft|feet|අඩි|මීටර්|மீ|அடி)?\s*(?:x|×|by|\*)\s*(\d+(?:\.\d+)?)\s*(ft|feet|අඩි|அடி)?/iu.exec(t);
    if (room && both) {
      const k = both[3] ? 0.3048 : 1;
      const [w, d] = [+both[1] * k, +both[2] * k].map((v) => Math.round(v * 10) / 10);
      if (w >= 1.2 && d >= 1.2 && w <= 9 && d <= 9) return [{ do: 'size', room, w, d }];
    }
    if (room && (IS.big.test(t) || IS.small.test(t) || (size.length && (IS.wide.test(t) || IS.long.test(t)))) && !/\b(?:add|another|new|build)\b/iu.test(t)) {
      const sign = IS.small.test(t) ? -1 : 1;
      const side = IS.wide.test(t) && !IS.long.test(t) ? 'w' : IS.long.test(t) && !IS.wide.test(t) ? 'd' : undefined;
      const to = size.length && side && (/\bto\b|\bexactly\b/i.test(t) || !(IS.big.test(t) || IS.small.test(t)));
      if (to) return [{ do: 'size', room, [side!]: Math.max(1.2, Math.min(9, Math.round(size[0] * 10) / 10)) }];
      return [{ do: 'size', room, by: sign * Math.min(4, size[0] ?? 0.5), ...(side ? { side } : {}) }];
    }
    const way = IS.left.test(t) ? 'left' : IS.right.test(t) ? 'right' : IS.front.test(t) ? 'front' : IS.back.test(t) ? 'back' : null;
    if (room && way && (IS.move.test(t) || !IS.go.test(t))) return [{ do: 'move', room, to: way }];
    const hour = spans(t, today).length ? null : hourIn(t);
    const out: Command[] = [];
    const adds = /\b(?:add|another|new|extra|build)\b|තව|අලුත්|එකතු|හදන්න|சேர்க்க|புதிய|இன்னொரு|கட்ட/iu.test(t) || (REMOVE.test(t) && !!ids.length);
    if (!adds) {
      if (IS.tour.test(t)) out.push({ do: 'view', view: 'tour' });
      else if (IS.above.test(t)) out.push({ do: 'view', view: 'above' });
      else if (IS.plan.test(t)) out.push({ do: 'view', view: 'plan' });
      else if (ids.length && (IS.go.test(t) || IS.walk.test(t))) out.push({ do: 'go', room: ids[0] });
      else if (IS.walk.test(t)) out.push({ do: 'view', view: 'walk' });
      if (hour !== null) out.push({ do: 'time', hour });
      if (!out.length && IS.around.test(t) && (IS.go.test(t) || IS.hide.test(t) || /\bshow\b/i.test(t))) out.push({ do: 'show', what: 'around', on: !IS.hide.test(t) });
      if (out.length) return out;
    }
    const plan = change(t);
    if (plan.length) return plan;
    // A room alone means: show it to me.
    if (ids.length && !adds && t.split(/\s+/).length <= 5) return [{ do: 'go', room: ids[0] }];
    const style = readStyle(t);
    return style ? [{ do: 'style', style }] : [];
  };

  const out: Command[] = [];
  for (const c of clauses(whole)) {
    const got = one(c);
    for (const g of got) if ('room' in g && g.room) last = g.room;
    out.push(...got);
  }
  if (!out.length) out.push(...change(whole));
  // Only one search at a time, and never the same command twice.
  const seen = new Set<string>();
  return out.filter((c) => { const k = c.do === 'improve' ? c.do : JSON.stringify(c); return !seen.has(k) && !!seen.add(k); }).slice(0, 6);
}

/** Leaves out anything that points at a room that does not exist. */
export function known(list: Command[], home: Home): Command[] {
  const ids = new Set([...home.rooms.map((r) => r.id), ...home.parts.map((p) => p.id), SLAB_ID]);
  return list.filter((c) => (!('room' in c) || !c.room || home.rooms.some((r) => r.id === c.room)) && (c.do !== 'swap' || home.rooms.some((r) => r.id === c.with)) && (c.do !== 'change' || !('part' in c.change) || ids.has(c.change.part)));
}
