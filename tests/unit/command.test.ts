import { describe, expect, it } from 'vitest';
import { known, readCommand } from '@/lib/ai/command';
import { Commands } from '@/lib/ai/schema';
import { partInfo } from '@/lib/house/changes';
import { sampleProject } from '@/lib/house/sample';

const p = sampleProject();
const home = { rooms: p.rooms, parts: partInfo(p), moveIn: p.family.moveIn };
const today = new Date('2026-12-27');
const say = (t: string) => readCommand(t, home, today);
const big = (room: string) => [{ do: 'size', room, by: 0.5 }];

const CASES: [string, unknown[]][] = [
  // English
  ['make the kitchen bigger', big('kitchen')],
  ['Make bedroom 2 wider by 0.5 m', [{ do: 'size', room: 'bed2', by: 0.5, side: 'w' }]],
  ['the living room should be 5 x 4.5 m', [{ do: 'size', room: 'living', w: 5, d: 4.5 }]],
  ['make the bathroom 1 smaller', [{ do: 'size', room: 'bath1', by: -0.5 }]],
  ['take me to the kitchen', [{ do: 'go', room: 'kitchen' }]],
  ['show me the bedroom upstairs at night', [{ do: 'go', room: 'upbed' }, { do: 'time', hour: 20 }]],
  ['show the house in the evening', [{ do: 'time', hour: 18.5 }]],
  ['what does it look like at 5pm', [{ do: 'time', hour: 17 }]],
  ['walk inside', [{ do: 'view', view: 'walk' }]],
  ['give me a tour', [{ do: 'view', view: 'tour' }]],
  ['show it from above', [{ do: 'view', view: 'above' }]],
  ['open the floor plan', [{ do: 'view', view: 'plan' }]],
  ['next stage', [{ do: 'stage', stage: 'next' }]],
  ['show stage 3', [{ do: 'stage', stage: 3 }]],
  ['show me the finished house', [{ do: 'stage', stage: 'last' }]],
  ['take off the roof', [{ do: 'show', what: 'roof', on: false }]],
  ['show the neighbourhood', [{ do: 'show', what: 'around', on: true }]],
  ['paint the walls blue', [{ do: 'style', style: { walls: 'sky' } }]],
  ['red floor and white walls', [{ do: 'style', style: { floor: 'red' } }, { do: 'style', style: { walls: 'white' } }]],
  ['make it look like an old walauwa', [{ do: 'style', style: { walls: 'white', roof: 'clay', floor: 'red', inside: 'warm', fabric: 'ochre' } }]],
  ['I want a modern style', [{ do: 'style', style: { walls: 'grey', roof: 'charcoal', floor: 'tile', inside: 'white', fabric: 'stone' } }]],
  ['move the kitchen to the back', [{ do: 'move', room: 'kitchen', to: 'back' }]],
  ['swap the kitchen and bathroom 1', [{ do: 'swap', room: 'kitchen', with: 'bath1' }]],
  ['improve my house', [{ do: 'improve', goal: 'all' }]],
  ['make the house cooler', [{ do: 'improve', goal: 'air' }]],
  ['I want more daylight', [{ do: 'improve', goal: 'light' }]],
  ['make it cheaper', [{ do: 'improve', goal: 'cost' }]],
  ['how much does the kitchen cost?', [{ do: 'answer', about: 'cost', room: 'kitchen' }]],
  ['what is the total cost', [{ do: 'answer', about: 'total' }]],
  ['when can we move in?', [{ do: 'answer', about: 'moveIn' }]],
  ['which room is the darkest?', [{ do: 'answer', about: 'worst' }]],
  ['is it safe?', [{ do: 'answer', about: 'safe' }]],
  ['how big is bedroom 1', [{ do: 'answer', about: 'size', room: 'bed1' }]],
  ['undo', [{ do: 'undo' }]],
  ['make the kitchen bigger and then show it in the evening', [...big('kitchen'), { do: 'time', hour: 18.5 }]],
  ['add a store room', [{ do: 'change', change: { type: 'addRoom', kind: 'store', floor: 0, due: 60 } }]],
  ['we can save Rs. 20,000 less each month', [{ do: 'change', change: { type: 'money', field: 'monthly', op: 'add', value: -0.2 } }]],
  ['We need bedroom 2 in 3 years', [{ do: 'change', change: { type: 'due', part: 'bed2', op: 'set', value: 36 } }]],
  ['kitchen', [{ do: 'go', room: 'kitchen' }]],
  // Sinhala
  ['කුස්සිය ලොකු කරන්න', big('kitchen')],
  ['කුස්සියට යන්න', [{ do: 'go', room: 'kitchen' }]],
  ['රෑට පෙන්නන්න', [{ do: 'time', hour: 20 }]],
  ['හවස පෙනුම බලන්න', [{ do: 'time', hour: 18.5 }]],
  ['බිත්ති නිල් පාට කරන්න', [{ do: 'style', style: { walls: 'sky' } }]],
  ['බිම රතු පාට කරන්න', [{ do: 'style', style: { floor: 'red' } }]],
  ['ගේ වැඩි දියුණු කරන්න', [{ do: 'improve', goal: 'all' }]],
  ['තව හුළං ඕන', [{ do: 'improve', goal: 'air' }]],
  ['කුස්සියට කීයද?', [{ do: 'answer', about: 'cost', room: 'kitchen' }]],
  ['ඊළඟ අදියර පෙන්වන්න', [{ do: 'stage', stage: 'next' }]],
  ['කුස්සිය පිටිපස්සට ගෙනියන්න', [{ do: 'move', room: 'kitchen', to: 'back' }]],
  ['වහල අයින් කරන්න', [{ do: 'show', what: 'roof', on: false }]],
  ['අඳුරුම කාමරය මොකක්ද?', [{ do: 'answer', about: 'worst' }]],
  ['එළිය වැඩිම කාමරය මොකක්ද?', [{ do: 'answer', about: 'best' }]],
  // Tamil
  ['எந்த அறை மிகவும் இருட்டு?', [{ do: 'answer', about: 'worst' }]],
  ['சமையலறையை பெரிதாக்கு', big('kitchen')],
  ['சமையலறைக்கு போங்கள்', [{ do: 'go', room: 'kitchen' }]],
  ['இரவில் காட்டு', [{ do: 'time', hour: 20 }]],
  ['சுவர்களை நீல நிறமாக்கு', [{ do: 'style', style: { walls: 'sky' } }]],
  ['வீட்டை மேம்படுத்து', [{ do: 'improve', goal: 'all' }]],
  ['சமையலறை செலவு எவ்வளவு?', [{ do: 'answer', about: 'cost', room: 'kitchen' }]],
  ['அடுத்த கட்டம் காட்டு', [{ do: 'stage', stage: 'next' }]],
  ['கூரையை நீக்கு', [{ do: 'show', what: 'roof', on: false }]],
];

describe('the assistant understands', () => {
  it.each(CASES)('%s', (text, want) => {
    const got = say(text);
    expect(Commands.safeParse({ commands: got }).success).toBe(true);
    expect(got).toEqual(want);
  });
  it('does nothing for words it does not know', () => {
    for (const t of ['', 'hello', 'asdf qwer', 'thank you', 'ස්තූතියි', 'நன்றி']) expect(say(t)).toEqual([]);
  });
  it('never points at rooms that do not exist', () => {
    expect(say('take me to bedroom 7')).toEqual([]);
    expect(known([{ do: 'go', room: 'pool' }, { do: 'swap', room: 'kitchen', with: 'x' }, { do: 'change', change: { type: 'removeRoom', part: 'y' } }], home)).toEqual([]);
  });
});
