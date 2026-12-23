// Pulls a delivery day and slot out of a message in any of the four languages.
import { dayOffset, istDate, weekday } from '../../common/time.js';
import type { Booking, Slot } from '../types.js';
import { words } from './text.js';

export const SLOT_ENDS: Record<Slot, number> = { morning: 12, afternoon: 17, evening: 21 };

const DAY_WORDS: [number, RegExp][] = [
  [2, words("day after tomorrow|day after|overmorrow|parso|parson|parsoon|naalai maru ?naal|nalai maru ?naal|naal?anniku|naalaikku maru ?naal", 'परसों|परसो|நாளை மறுநாள்|நாளைக்கு மறுநாள்|நாளை மறுதினம்|நாளன்னிக்கு|மறுநாள்', 'giu')],
  [3, words('narso|narson|tarso|tarson', 'नरसों|तरसों', 'giu')],
  [1, words('tomorrow|tommorow|tommorrow|tomorow|tmrw|tmr|tmw|kal|naalai|nalai|naalaikku|naalaiku|nalaikku|nalaiku|naalaiki', 'कल|நாளைக்கு|நாளை', 'giu')],
  [0, words('today|tonight|this (?:morning|afternoon|evening)|aaj|indru|innaiku|innaikku|inniku|innikku', 'आज|இன்று|இன்னைக்கு|இன்னிக்கு', 'giu')],
];
const WEEKDAYS = [
  words('sunday|sun|itwar|ravivar|nyayiru|gnayiru', 'रविवार|इतवार|ஞாயிறு|ஞாயிற்று', 'giu'),
  words('monday|mon|somvar|somwar|thingal', 'सोमवार|திங்கள்|திங்கட்', 'giu'),
  words('tuesday|tue|tues|mangalvar|mangalwar|sevvai', 'मंगलवार|செவ்வாய்', 'giu'),
  words('wednesday|wed|budhvar|budhwar|budhan', 'बुधवार|புதன்', 'giu'),
  words('thursday|thu|thur|thurs|guruvar|guruwar|veervar|viyazhan', 'गुरुवार|वीरवार|வியாழன்|வியாழக்', 'giu'),
  words('friday|fri|shukravar|shukrawar|velli', 'शुक्रवार|வெள்ளி', 'giu'),
  words('saturday|sat|shanivar|shaniwar|sani', 'शनिवार|சனி', 'giu'),
];
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, एक: 1, दो: 2, तीन: 3, चार: 4, இரண்டு: 2, மூன்று: 3, நான்கு: 4 };
const IN_DAYS = /(\d{1,2}|one|two|three|four|five|six|ek|do|teen|char|chaar|paanch|एक|दो|तीन|चार|இரண்டு|மூன்று|நான்கு)\s*(?:days?|din|दिन|நாட்கள்|நாள்|naal)(?!\p{L})/giu;
const NEXT_WEEK = words('next week|agle hafte|agle week|adutha vaaram', 'अगले हफ्ते|अगले सप्ताह|அடுத்த வாரம்', 'giu');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MONTH = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/gi;
const MONTH_DAY = /(?<![a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?!\d)/gi;
const NUMERIC_DATE = /(?<![\d-])(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?(?![\d-])/g;
const DAY_ONLY = /(?<!\d)(\d{1,2})(?:(?:st|nd|rd|th)(?!\s*(?:cross|main|floor|block|street|lane|phase|stage|road|avenue))|\s*(?:tarikh|tareekh|तारीख|ம் தேதி|தேதி))(?!\p{L})/giu;

const SLOT_WORDS: [Slot, RegExp][] = [
  ['afternoon', words('afternoon|noon|lunch ?time|dopahar|dopeher|dophar|dupahar|mathiyam|madhiyam|mathyanam|pirpagal', 'दोपहर|மதியம்|மதிய|பிற்பகல்', 'giu')],
  ['morning', words('morning|mrng|subah|subha|savere|sawere|kaalai|kaalaila|kaalaiyil|kalaila', 'सुबह|सवेरे|காலை', 'giu')],
  ['evening', words('evening|evng|eve|night|tonight|shaam|sham|shyam|raat|maalai|maalaila|maalaiyil|iravu|after (?:office|work)|office ke baad', 'शाम|रात|மாலை|இரவு|சாயங்காலம்', 'giu')],
];
const CLOCK = /(?<![\d/-])(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|baje|bje|o'?clock|बजे|மணி|mani)(?!\p{L})/giu;
const RELATIVE_CLOCK = /(?<!\p{L})(?:after|before|by|around|post)\s+(\d{1,2})(?!\d|\s*(?:days?|din|weeks?|hours?|st|nd|rd|th|\/|-))/giu;
const ANYTIME = words('any ?time|whenever|asap|as soon as possible|jaldi|kabhi bhi|earliest|eppo venumnalum|seekiram|sikiram', 'कभी भी|जल्दी|எப்போது வேண்டுமானாலும்|எப்ப வேணும்னாலும்|சீக்கிரம்|விரைவில்');

// "not tomorrow", "won't be home today", "kal nahi", "நாளை வேண்டாம்"
const DENY_BEFORE = /(?:(?<!\p{L})(?:not|cannot|can't|cant|don't|dont|won't be|won't|except|busy|travelling|traveling))\s+(?:(?!deliver|send|bring)[\p{L}']+\s+){0,2}$/iu;
const DENY_AFTER = /^\s*(?:(?:ko|ke|tak|on|in the|slot|main|mein|subah|shaam|dopahar|morning|evening|afternoon|को|में|सुबह|शाम|दोपहर|காலை|மாலை|மதியம்)\s+)?(?:(?:nahi|nahin|nhi|mat|busy|is not|isn't|won't|doesn't|not|vendam|venda|mudiyathu|illa)(?!\p{L})|नहीं|नही|मत|வேண்டாம்|முடியாது|இல்லை)/iu;

interface Found<T> { value: T; start: number; end: number }

/**
 * Returns { date, slot, anytime, rest }. `rest` is the message without the
 * parts the customer ruled out, so "not tomorrow" is not read as "no".
 */
export function readWhen(text: string, now: number) {
  const greetingFree = text.replace(/good (morning|afternoon|evening|night)|शुभ (संध्या|रात्रि)|காலை வணக்கம்|மாலை வணக்கம்/giu, ' ');
  const today = istDate(now);
  const month = Number(today.slice(5, 7));
  const dayOfMonth = Number(today.slice(8, 10));

  const days: Found<string>[] = [];
  const taken: [number, number][] = [];
  const free = (m: RegExpExecArray) => !taken.some(([a, b]) => m.index < b && m.index + m[0].length > a);
  const add = <T>(list: Found<T>[], m: RegExpExecArray, value: T | null) => {
    if (!free(m)) return;
    taken.push([m.index, m.index + m[0].length]);
    if (value !== null) list.push({ value, start: m.index, end: m.index + m[0].length });
  };

  for (const m of greetingFree.matchAll(DAY_MONTH)) add(days, m, monthDay(+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, today));
  for (const m of greetingFree.matchAll(MONTH_DAY)) add(days, m, monthDay(+m[2], MONTHS.indexOf(m[1].toLowerCase()) + 1, today));
  for (const m of greetingFree.matchAll(NUMERIC_DATE)) if (+m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31 && (+m[2] === month || +m[2] === (month % 12) + 1)) add(days, m, monthDay(+m[1], +m[2], today));
  for (const m of greetingFree.matchAll(IN_DAYS)) add(days, m, istDate(now, Number(m[1]) || NUMBER_WORDS[m[1].toLowerCase()]));
  for (const m of greetingFree.matchAll(NEXT_WEEK)) add(days, m, istDate(now, 7));
  for (const m of greetingFree.matchAll(DAY_ONLY)) if (+m[1] >= 1 && +m[1] <= 31) add(days, m, monthDay(+m[1], +m[1] < dayOfMonth ? (month % 12) + 1 : month, today));
  for (const [offset, re] of DAY_WORDS) for (const m of greetingFree.matchAll(re)) add(days, m, istDate(now, offset));
  WEEKDAYS.forEach((re, index) => {
    for (const m of greetingFree.matchAll(re)) add(days, m, istDate(now, (index - weekday(today) + 7) % 7));
  });

  taken.length = 0;
  const slots: Found<Slot>[] = [];
  for (const [slot, re] of SLOT_WORDS) for (const m of greetingFree.matchAll(re)) add(slots, m, slot);
  if (!slots.length) {
    for (const m of greetingFree.matchAll(CLOCK)) add(slots, m, clockSlot(+m[1], m[3]));
    for (const m of greetingFree.matchAll(RELATIVE_CLOCK)) add(slots, m, clockSlot(+m[1], ''));
  }

  const denied: Found<unknown>[] = [];
  const pick = <T>(list: Found<T>[]): T | null => {
    const kept = list.filter((x) => {
      const no = DENY_BEFORE.test(greetingFree.slice(0, x.start)) || DENY_AFTER.test(greetingFree.slice(x.end)) || isPast(greetingFree, x);
      if (no) denied.push(x);
      return !no;
    });
    return kept.sort((a, b) => a.start - b.start).at(-1)?.value ?? null; // the last one said wins
  };
  const date = pick(days);
  let slot = pick(slots);
  if (slot === null && /tonight/i.test(greetingFree)) slot = 'evening';

  let rest = greetingFree;
  for (const x of denied.sort((a, b) => b.start - a.start)) {
    const after = rest.slice(x.end).replace(DENY_AFTER, ' ');
    rest = `${rest.slice(0, x.start)} ${after}`;
  }
  return { date, slot, anytime: ANYTIME.test(text), rest, deniedDay: denied.some((d) => (days as Found<unknown>[]).includes(d)) };
}

// Hindi "kal" is both yesterday and tomorrow: "kal courier aaya tha" is the past.
function isPast(text: string, x: Found<unknown>) {
  if (!/^(kal|कल|parso|parson|परसों|परसो)$/i.test(text.slice(x.start, x.end))) return false;
  const clause = text.slice(x.end).split(/[.,!?।]|\s(?:lekin|par|but|aur|ab|लेकिन|और|अब)\s/)[0];
  return /(?<!\p{L})(tha|thi|the|aaya|aye|aaye|gaya|gaye)(?!\p{L})|था|थी|थे|आया|आए|गया/iu.test(clause);
}

function monthDay(day: number, monthNumber: number, today: string) {
  let year = Number(today.slice(0, 4));
  if (monthNumber < Number(today.slice(5, 7)) - 6) year += 1; // a January date said in December
  const date = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return Number.isNaN(Date.parse(date)) ? null : date;
}

function clockSlot(hour: number, unit: string): Slot | null {
  if (hour > 24) return null;
  let h = hour;
  if (/^p/i.test(unit) && h < 12) h += 12;
  else if (!/^a/i.test(unit) && h >= 1 && h <= 8) h += 12; // "5 baje" is 5 pm for a delivery
  if (h < 12) return 'morning';
  return h < 17 ? 'afternoon' : 'evening';
}

export type DateProblem = 'past' | 'sunday' | 'too_far' | 'slot_over';

/** null when the TMS will take this date and slot, otherwise the reason. */
export function dateProblem(date: string, slot: Slot | null | undefined, now: number): DateProblem | null {
  const offset = dayOffset(date, now);
  if (offset < 0) return 'past';
  if (weekday(date) === 0) return 'sunday';
  if (offset > 3) return 'too_far';
  if (offset === 0 && slotOver(slot || 'evening', now)) return 'slot_over';
  return null;
}
const slotOver = (slot: Slot, now: number) => new Date(now + 5.5 * 3600e3).getUTCHours() >= SLOT_ENDS[slot];

export function openDates(now: number) {
  return [0, 1, 2, 3].map((n) => istDate(now, n)).filter((d) => !dateProblem(d, null, now));
}
export function earliest(now: number, date?: string | null, slot?: Slot | null): Booking | null {
  for (const d of date ? [date] : openDates(now)) {
    for (const s of slot ? [slot] : (Object.keys(SLOT_ENDS) as Slot[])) if (!dateProblem(d, s, now)) return { date: d, slot: s };
  }
  return null;
}
