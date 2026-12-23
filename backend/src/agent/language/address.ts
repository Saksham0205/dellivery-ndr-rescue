// Reads house/street, landmark and pincode from free text. This runs on our own
// server on purpose: addresses are never sent to a third-party model.
import type { AddressParts, Expecting } from '../types.js';
import { words } from './text.js';

const CITY_BY_PIN: Record<string, string> = { 110: 'Delhi', 226: 'Lucknow', 302: 'Jaipur', 400: 'Mumbai', 411: 'Pune', 500: 'Hyderabad', 560: 'Bengaluru', 600: 'Chennai', 641: 'Coimbatore', 800: 'Patna' };
export const cityForPincode = (pin: string | null | undefined) => CITY_BY_PIN[String(pin).slice(0, 3)] || null;

const CITY = /^(?:new )?(delhi|lucknow|jaipur|mumbai|bombay|pune|hyderabad|bengaluru|bangalore|chennai|madras|coimbatore|patna|दिल्ली|नई दिल्ली|लखनऊ|जयपुर|मुंबई|पुणे|हैदराबाद|बेंगलुरु|पटना|சென்னை|கோயம்புத்தூர்|கோவை|மும்பை|பெங்களூரு)$/iu;
const PIN_WORD = '(?:pin\\s*-?\\s*code|pin|zip(?:\\s*code)?|पिन\\s*कोड|पिन|பின்\\s*கோடு|பின்|அஞ்சல் குறியீடு)';
const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;

export const ADDRESS_WORD = words(
  'address|addr|adress|flat|house|h\\.? ?no|plot|door|shop|block|sector|lane|gali|galli|road|rd|street|st|nagar|colony|apartments?|apts?|society|tower|villa|phase|cross|main road|layout|floor|makaan|makan|ghar ka number|house ?number|pata|landmark|office',
  'पता|मकान|फ्लैट|प्लॉट|घर का नंबर|गली|सड़क|नगर|कॉलोनी|முகவரி|வீட்டு எண்|தெரு|சாலை|நகர்|பிளாட்');
const HOUSE = /^(?:flat|house|h\.?\s?no|plot|door|shop|block|room|villa|no\.?|#|मकान|फ्लैट|प्लॉट|வீட்டு எண்|பிளாட்)?[\s.:#-]*(?:no\.?\s*|number\s*)?[a-z]{0,2}[-/ ]?\d/iu;

const BEFORE_LANDMARK = /(?<!\p{L})(near ?by|near|landmark(?:\s+is)?|close to|next to|opposite to|opposite|opp\.?|behind|beside|in front of|लैंडमार्क|லேண்ட்மார்க்)\s*[:-]?\s+(.+)$/iu;
const AFTER_LANDMARK = /^(.+?)\s*(?:\s(?:ke|k|ki)\s+(paas|pass|pas|nazdeek|bagal|saamne|samne|peeche|piche)(?!\p{L})|\s(?:के|की)\s*(पास|नजदीक|बगल|सामने|पीछे)|\s*(அருகில்|அருகே|பக்கத்தில்|கிட்ட|எதிரில்|பின்னால்)|\s(arugil|pakkathula|pakkathil|kitta|ethiril)(?!\p{L}))/iu;
const NO_LANDMARK = words('no landmark|landmark nahi|koi landmark nahi|landmark illai|landmark illa', 'कोई लैंडमार्क नहीं|லேண்ட்மார்க் இல்லை');

const LEAD_IN = [
  /^[^\d:]{0,60}:\s*(?=.*\d)/u, // "deliver to my office instead: Plot 9"
  /^(?:mera |mere |hamare )?(?:ghar|makaan|makan) ka (?:number|no\.?)(?!\p{L})\s*(?:hai |:)?\s*/iu,
  /^(?:the |my |mera |meri |full |new |correct |right |complete |naya |sahi |poora |pura |actual |delivery )*(?:address|addr|adress|pata)\s*(?:is wrong|galat hai|galat|wrong)?\s*(?:is|hai|:|-|=)*\s*(?=.)/iu,
  /^(?:मेरा |नया |सही |पूरा )*पता\s*(?:है|:|-)*\s*/u,
  /^(?:என் |புதிய |சரியான |முழு )*முகவரி\s*(?::|-)*\s*/u,
  /^(?:it is|it's|its|this is|is|yes|yeah|haan|ha|ok|okay|no|nahi|sorry|actually|please|pls|kindly|i live at|i live in|i stay at|i am at|mera ghar|mai|deliver (?:it )?(?:to|at)|send (?:it )?(?:to|at)|change (?:it )?to|update (?:it )?to|use|हाँ|हां|नहीं|माफ कीजिए|ஆம்|இல்லை|மன்னிக்கவும்)(?!\p{L})[\s,:-]*/iu,
];
const TRAILING = /(?:[\s,;-]+(?:and|hai|h|he|है|aur|please|pls|only|with|at|ஆகும்))+$/iu;
const DELIVERY_TAIL = /(?<!\p{L})(?:please |pls )?(?:deliver|send|come|bring|bhej\p{L}*|pahuncha\p{L}*|tomorrow|today|day after|kal|parso|aaj|भेज\p{L}*|कल|परसों|आज|நாளை|இன்று|அனுப்பு\p{L}*)(?!\p{L}).*$/iu;

/**
 * expecting: the part we just asked for ('house' | 'landmark' | 'pincode' | 'address') or null.
 * Returns null when the message holds no address information.
 */
export function readAddress(raw: string, { expecting = null }: { expecting?: Expecting } = {}): AddressParts | null {
  let text = raw.replace(PHONE, ' ');
  // Asked for a pincode and got mostly digits ("4000 21"): it is a pincode, never a house number.
  if (expecting === 'pincode' && /^\D{0,25}\d[\d ]{2,8}\D{0,12}$/.test(text)) {
    const pin = text.replace(/\D/g, '');
    return /^[1-9]\d{5}$/.test(pin) ? { pincode: pin } : { badPincode: pin };
  }
  const looksLikeAddress = ADDRESS_WORD.test(text) || new RegExp(`(?<!\\p{L})${PIN_WORD}`, 'iu').test(text);
  const digits = text.match(/(?<!\d)[1-9]\d{5}(?!\d)/g);
  if (!expecting && !looksLikeAddress && !(digits && /,/.test(text))) return null;

  const out: AddressParts = {};
  if (NO_LANDMARK.test(text)) {
    out.noLandmark = true;
    text = text.replace(NO_LANDMARK, ' ');
  }

  // --- pincode ---
  const negatedPin = /(?:not|nahi|नहीं)\s+\d{6}|\d{6}\s+(?:nahi|नहीं|இல்லை)/giu;
  text = text.replace(negatedPin, ' ');
  const spaced = text.match(new RegExp(`${PIN_WORD}[^\\d,]{0,12}([1-9]\\d{2})[ -](\\d{3})(?!\\d)`, 'iu'));
  const good = text.match(/(?<!\d)[1-9]\d{5}(?!\d)/g)?.at(-1);
  const named = text.match(new RegExp(`${PIN_WORD}[^\\d,.]{0,14}(\\d{1,9})(?!\\d)`, 'iu'))?.[1];
  const tail = text.match(/[,\s](\d{4,8})[\s.]*(?:hai|है)?$/iu)?.[1];
  if (good) out.pincode = good;
  else if (spaced) out.pincode = spaced[1] + spaced[2];
  else if (named || tail) out.badPincode = named || tail;

  const pin = out.pincode || out.badPincode;
  if (pin) {
    const loose = pin.split('').join('[ -]?');
    text = text.replace(new RegExp(`(?:${PIN_WORD}\\s*(?:is|hai|number|no\\.?|है|:|-)*\\s*)?${loose}(?:\\s*(?:hai|है))?`, 'giu'), ' ');
  }
  text = text.replace(new RegExp(`(?<!\\p{L})${PIN_WORD}(?!\\p{L})(?:\\s*(?:is|hai|है|:|wrong|galat))*`, 'giu'), ' ');

  // --- the rest, piece by piece ---
  const lines: string[] = [];
  for (const sentence of splitSentences(text)) {
    for (const piece of clean(sentence).split(/[,;]+/)) {
      let part = clean(piece);
      if (!part) continue;
      const city = part.match(CITY);
      if (city) continue; // the pincode decides the city
      const before = part.match(BEFORE_LANDMARK);
      const after = before ? null : part.match(AFTER_LANDMARK);
      if (before) {
        const bare = /^(near|landmark|close|लैंडमार्क|லேண்ட்மார்க்)/i.test(before[1]);
        out.landmark = clean((bare ? '' : `${before[1]} `) + before[2].replace(/^(?:near|is|:)\s+/i, ''));
        part = clean(part.slice(0, before.index));
      } else if (after) {
        const place = clean(after[1].replace(/^(?:landmark|mera ghar|ghar|hamara ghar)\s+/iu, ''));
        if (HOUSE.test(place) && place.split(' ').length > 3) part = place; // no comma: too risky to split
        else {
          out.landmark = place;
          part = '';
        }
      }
      if (part && isStreet(part, expecting, lines.length > 0)) lines.push(part);
    }
  }
  if (lines.length) {
    const line = lines.join(', ');
    if (/\d/.test(line)) out.line1 = line;
    else if (!out.landmark && expecting === 'landmark') out.landmark = line;
    else out.area = line;
  }
  if (expecting === 'house' && !out.line1) {
    const house = text.match(/^\D{0,25}?([a-z]{0,2}[-/]?\d{1,4}(?:[-/]?[a-z0-9]{1,3})?)\b/i);
    if (house) out.line1 = house[1];
  }
  return Object.keys(out).length ? out : null;
}

function splitSentences(text: string) {
  return text.split(/(?<=[।!?\n])\s*|(?<!(?:^|[\s,])(?:no|st|dr|opp|nr|apt|bldg|h|rd|mr|mrs|smt|flr))\.(?:\s+|$)/iu);
}

function clean(value: string) {
  let v = value.trim();
  for (let again = true; again; ) {
    const start = v;
    for (const re of LEAD_IN) v = v.replace(re, '').trim();
    v = v.replace(TRAILING, '').replace(/^[\s,.:;-]+|[\s,.:;।!-]+$/g, '');
    again = v !== start;
  }
  return v;
}

const CHATTER = words(
  'wrong|galat|missing|incomplete|incorrect|change|update|different|sorry|house no|house number|ghar ka number|phone|band|switched|home|tha|nahi|not|was|want|chahiye|cash|order|please|call|message|refund|discount|online',
  'गलत|नहीं|था|चाहिए|தவறு|இல்லை|வேண்டும்');

const NOT_STREET = /\d\s*(?:a\.?m|p\.?m|baje|bje|o'?clock|days?|din|%|rs|rupees|minutes?|hours?)(?!\p{L})|\d\s*(?:बजे|दिन|மணி|நாள்)|[₹%]|(?<!\p{L})(?:after|before|around|by|rs\.?)\s*\d/iu;

function isStreet(part: string, expecting: Expecting, alreadyInAddress: boolean) {
  if (NOT_STREET.test(part)) return false;
  if (part.length < 3 && !/\d/.test(part)) return false;
  const hasNumber = /\d/.test(part.replace(DELIVERY_TAIL, ''));
  if (DELIVERY_TAIL.test(part) && !HOUSE.test(part)) return false;
  if (CHATTER.test(part) && !HOUSE.test(part)) return false;
  if (hasNumber && (HOUSE.test(part) || ADDRESS_WORD.test(part) || alreadyInAddress || expecting)) return true;
  if (ADDRESS_WORD.test(part) && part.split(' ').length > 1) return true;
  return alreadyInAddress || expecting === 'landmark';
}
