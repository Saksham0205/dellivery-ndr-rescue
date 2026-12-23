import type { Lang } from '../types.js';
import { words } from './text.js';

const HINGLISH = words(
  'hai|hain|haan|haa|nahi|nahin|nhi|kal|parso|parson|aaj|abhi|subah|shaam|sham|dopahar|raat|chahiye|chaiye|karo|kardo|karna|kar|bhej|bhejo|bhejna|ghar|mera|meri|mere|mujhe|maine|main|mein|aap|tum|kya|kyun|kaun|kab|kahan|paas|galat|theek|thik|sahi|wapas|vapas|aao|aana|jao|ja|le|lo|dena|dedo|phir|toh|bhaiya|bhai|batao|bilkul|ji|ke|ki|ka|ko|pe|tha|thi|aur|lekin|bekaar|bekar|pagal|dimaag|raha|rahe|hoon|hun|paise|kitna|yeh|ye|woh',
  '', 'giu');
const TANGLISH = words(
  'naalai|nalai|naalaikku|nalaiku|naalaiku|naalaikki|innaiku|inniku|indru|vaanga|vanga|venum|vendum|vendam|venda|illa|illai|aama|aamaam|seri|enna|eppo|eppadi|yaar|anuppunga|anupunga|kaalai|kaalaila|maalai|maalaila|mathiyam|madhiyam|panam|pannunga|pannala|irukku|iruken|enga|naan|neenga|sollunga|kudunga|thirumba',
  '', 'giu');
const ENGLISH = words(
  "the|is|are|am|was|were|i|i'm|i'll|my|me|it|you|your|we|this|that|please|want|need|deliver|send|tomorrow|today|day|after|before|morning|evening|afternoon|can|could|will|would|not|don't|didn't|never|wrong|give|what|who|where|when|why|how|and|but|for|to|at|on|in|have|be|yes|correct|instead",
  '', 'giu');

const count = (re: RegExp, text: string) => (text.match(re) || []).length;

/** The language to answer in. Short neutral messages keep the current one. */
export function detectLanguage(text: string, current: Lang): Lang {
  if (/[\u0b80-\u0bff]/.test(text)) return 'ta';
  if (/[\u0900-\u097f]/.test(text)) return 'hi';
  const hinglish = count(HINGLISH, text);
  const tanglish = count(TANGLISH, text);
  const english = count(ENGLISH, text);
  if (tanglish && tanglish >= hinglish) return 'ta';
  if (hinglish && hinglish >= english) return 'hinglish';
  if (hinglish >= 2) return 'hinglish';
  if (english >= 3 && !hinglish && !tanglish) return 'en';
  return current;
}
