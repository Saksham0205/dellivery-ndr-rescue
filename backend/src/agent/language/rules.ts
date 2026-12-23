// Deterministic understanding. Fast, free, private and testable; the optional
// model in llm.js only sees messages this file could not place.
import type { Expecting, Lang, Understanding } from '../types.js';
import { readAddress } from './address.js';
import { detectLanguage } from './language.js';
import { tidy, words } from './text.js';
import { readWhen } from './when.js';

const OPT_OUT_EXACT = /^(?:please |pls )?(?:stop|stop it|stop now|unsubscribe|opt ?-?out|band karo|bas karo|band kar do|बंद करो|बंद करें|बंद कीजिए|स्टॉप|நிறுத்து|நிறுத்துங்கள்|ஸ்டாப்|niruthunga)(?: please| pls| now)?[\s.!]*$/iu;
const OPT_OUT = words(
  "(?:stop|quit) (?:\\p{L}+ ){0,2}(?:messag\\p{L}*|msgs?|texts?|texting|sms|whatsapp\\p{L}*|contacting|sending|bhejna|bhejo|spam\\p{L}*)|(?:don't|dont|do not|never) (?:ever )?(?:message|text|contact|msg|whatsapp|write to) me|(?:don't|dont|do not) (?:send|want) (?:me )?(?:any |more |any more |these )*(?:messages?|msgs?|texts?)|unsubscribe|opt me out|opt out|remove (?:my|this) number|no more messages?|(?:messages?|msgs?|sms) (?:\\p{L}+ ){0,2}(?:mat|band|na) ?(?:karo|kar|bhejo|bhejna|kijiye|kariye)?|bhejna band|(?:messages?|msg) (?:anuppa\\p{L}*|vendam|venda|niruthu\\p{L}*)",
  '(?:मैसेज|मेसेज|संदेश).{0,15}(?:मत|बंद|ना भेज|न भेज)|भेजना बंद|(?:மெசேஜ்|செய்தி|மெசேஜ|குறுஞ்செய்தி).{0,25}(?:வேண்டாம்|நிறுத்த|அனுப்பாதீ)');
const ABUSE = words(
  'idiots?|useless|stupid|fools?|(?:go to )?hell|shit\\p{L}*|bullshit|fuck\\p{L}*|f\\*+k?\\p{L}*|wtf|bastards?|bloody|damn|morons?|pathetic|worst|nonsense|rubbish|crap|losers?|pagal|bekaar|bekar|bakwaa?s|dimaa?g|chuti?ya?\\p{L}*|bhosd\\p{L}*|madarch\\p{L}*|behe?nch\\p{L}*|bhench\\p{L}*|gaandu?|gandu|haraa?mi\\p{L}*|kamine?\\p{L}*|kutt[ae]|saala|saale|nikamm[ae]|tatti|muttal\\p{L}*|loosu|punda|thevidi\\p{L}*|thollai',
  'बेकार|पागल|बकवास|हरामी|कुत्त|साले|साला|चूति|मादर|बहनच|कमीन|निकम्म|परेशान मत|दिमाग|பயனற்ற|முட்டாள்|தொல்லை|நாயே|பைத்திய|கேவலம|மோசமான');
const MONEY = words(
  "discounts?|disc|\\d+ ?% ?(?:off)?|(?:rs|₹) ?\\d+ off|\\d+ off|offers?|coupons?|cash ?back|refunds?|free (?:delivery|shipping|gift)|compensat\\p{L}*|money back|less price|lower (?:the )?price|reduce (?:the )?(?:price|amount)|waive|kam kar\\p{L}*|kuch kam|sasta|chhoo?t|chhut|muft|paise (?:wapas|vapas|return)|thallupadi",
  'छूट|डिस्काउंट|रिफंड|पैसे वापस|कम कर|मुफ्त|தள்ளுபடி|ரீஃபண்ட்|ரீபண்ட்|பணத்தை திரும்ப|பணம் திரும்ப|இலவச');
const KEEP = words(
  "(?:don't|dont|do not|never|didn't|did not|not) (?:\\p{L}+ ){0,2}(?:cancel\\p{L}*|refuse\\p{L}*|reject\\p{L}*|return(?: it)?|send it back)|never (?:refused|cancelled|rejected)|(?:cancel|return|refuse|reject|mana|wapas) (?:mat|na|nahi|nahin|nhi)(?: (?:karo|karna|kiya|kare))?",
  '(?:रद्द|कैंसिल|वापस|मना) (?:मत|नहीं|न |ना )|ரத்து (?:செய்ய |பண்ண )?(?:வேண்டாம்|செய்யாதீர்கள்)|திருப்பி அனுப்ப ?வேண்டாம்|மறுக்கவில்லை');
const NOT_ORDERED = words(
  "(?:never|not|didn't|didnt|did not|haven't|have not) (?:\\p{L}+ ){0,2}(?:order(?:ed)?|placed?|buy|bought|purchased?)(?! (?:is|was))|not my (?:order|parcel|package)|wrong (?:person|number)|galat number|order (?:hi |to |toh )?(?:nahi|nahin|nhi) (?:kiya|kia|kari|ki|diya)|(?:nahi|nahin|nhi) (?:mangaya|mangwaya|manga)|(?:mangaya|mangwaya) (?:hi )?(?:nahi|nahin|nhi)|mera order (?:nahi|nhi)|order (?:pannala|pannalai|pannave illa|seiyavillai|panala)",
  'ऑर्डर (?:ही |तो )?नहीं (?:किया|दिया)|(?:नहीं) (?:मंगवाया|मंगाया)|(?:मंगवाया|मंगाया) (?:ही )?नहीं|मेरा ऑर्डर नहीं|ஆர்டர் (?:செய்யவில்லை|செய்யல|பண்ணல|பண்ணவில்லை|செய்யவே இல்லை)|என்னுடைய ஆர்டர் இல்லை');
const REFUSE = words(
  "(?:don't|dont|do not|no longer) (?:\\p{L}+ ){0,1}(?:want|need|require)|not interested|not needed|not required|no need|return (?:it|this|the (?:order|parcel|package)|kar\\p{L}*)|return|(?:send|take) (?:it |this )?back|cancel\\p{L}*|reject|refuse|changed my mind|bought (?:it )?(?:elsewhere|from)|stop (?:the |this |my )?(?:delivery|order|shipment|parcel)|(?:nahi|nahin|nhi) (?:chahiye|chaiye|chahie|chahiya|lena|lunga|loonga|lungi)|(?:chahiye|chaiye) (?:hi )?(?:nahi|nhi)|mat (?:bhejo|bhejna|lao)|(?:wapas|vapas)(?! (?:aa|aau))|zaroorat nahi|jarurat nahi|vendam|venda|thiruppi\\p{L}*",
  'नहीं (?:चाहिए|लेना|लूंगा|लूँगा)|चाहिए नहीं|वापस(?! आ)|रद्द|कैंसिल|जरूरत नहीं|मत भेज|வேண்டாம்|திருப்பி|ரத்து');
const WANT = words(
  "want|need it|still need|send it|deliver it|chahiye|chaiye|chahie|bhej do|bhejo|bhejna|bhej dijiye|laa? do|le aao|venum|vendum|venumm|anuppunga|kondu vaanga",
  'चाहिए|भेज दो|भेज दीजिए|भेजिए|भेजें|ले आओ|வேண்டும்|வேணும்|அனுப்புங்கள்|அனுப்புங்க|கொண்டு வாருங்கள்');
const DELIVER = words(
  "deliver\\p{L}*|re-?deliver|send|come|bring|drop|re-?attempt|reschedule|schedule|try again|bhej\\p{L}*|aa ?ja\\p{L}*|aao|aana|aaiye|laa?na|la do|le aao|dena|works?|theek|thik|free|available|home|ghar|anuppu\\p{L}*|vaanga|vanga|kudunga|slot",
  'डिलीवर|डिलीवरी|भेज|आ जा|आइए|आओ|आना|ला दो|दे दो|घर|டெலிவரி|அனுப்பு|வாருங்கள்|வாங்க|கொண்டு|கொடுங்கள்|வீட்டில்');
const PAID = words(
  "already paid|paid already|have paid|i paid|payment (?:is )?(?:done|made|complete|completed|ho gay[ai]|kar di\\p{L}*)|(?:pay|paisa|paise) (?:kar|de) (?:diya|chuka|chuki|di)|(?:pay|payment) panniten|panam kuduthuten",
  '(?:पेमेंट|भुगतान) (?:कर दिया|हो गया|कर चुक)|पैसे दे दिए|ஏற்கனவே (?:பணம்|செலுத்தி)|பணம் செலுத்திவிட்டேன்|செலுத்திவிட்டேன்');
const CASH = words(
  "(?:pay|give|with|by|in|only|prefer) cash|cash only|cash on delivery|cod|cash (?:is )?(?:ready|available)|have (?:the )?cash|cash (?:de|hi|ready|rakh|arrange)\\p{L}*(?: \\p{L}+)?|cash hai|not online|online nahi|don't want to pay online|panam (?:ready|irukku)|cash (?:irukku|tharen)",
  'नकद (?:दूंगा|दूँगा|दे दूं|दे दूँ|है|तैयार|ही)|कैश (?:है|दूंगा|दूँगा|तैयार|ही)|ऑनलाइन नहीं|பணம் (?:இருக்கிறது|இருக்கு|தயார்|தருகிறேன்)|ரொக்கம்(?! இல்லை)');
const NO_CASH = words(
  "(?:no|not|didn't|didnt|don't|dont|without|out of) (?:\\p{L}+ ){0,2}cash|cash (?:nahi|nahin|nhi|illa|illai|khatam)|panam (?:illa|illai)",
  '(?:नकद|कैश) (?:नहीं|खत्म)|பணம் இல்லை|ரொக்கம் இல்லை');
const ONLINE = words(
  "(?<!ordered |bought |order )online|upi|gpay|g ?pay|google pay|phone ?pe|paytm|(?:credit|debit) card|by card|card se|net ?banking|pre ?paid|pay now|(?:payment|pay) link|qr(?: code)?|link (?:bhej|send|do|anuppu)\\p{L}*|send (?:me )?(?:the |a )?link",
  'ऑनलाइन|यूपीआई|पेमेंट लिंक|लिंक भेज|भुगतान|ஆன்லைன|யுபிஐ|லிங்க்|கார்டு');
const HUMAN = words(
  "(?:talk|speak|connect|chat|transfer) (?:me )?(?:to|with) \\p{L}+|call me(?: back)?|(?:real|actual) (?:person|human)|human|customer (?:care|support|service)|supervisor|manager|(?:phone|call) (?:karo|kariye|kijiye|kar do|karwao|pannunga)|(?:kisi se )?baat (?:karni|karna|karao|karwao|karo)|insaan",
  'कॉल (?:करो|करें|कीजिए|कर दो)|फोन (?:करो|करें|कीजिए)|बात कर(?:नी|ना|ाओ|वाओ)|कस्टमर केयर|மேனேஜர்|அழையுங்கள்|கூப்பிடுங்கள்|பேச வேண்டும்|பேசணும்');
const CALL_FIRST = words(
  "(?:call|phone|ring) (?:me )?(?:\\p{L}+ ){0,2}(?:before|once|when|on arrival|first)|before (?:coming|delivery|delivering|arriving)|(?:aane|ane|delivery|pahunchne|aana) (?:se |ke )?pehle|vara(?:thukku)? munnadi",
  '(?:आने|डिलीवरी) (?:से|के) पहले|வருவதற்கு முன்|வரும் முன்');
const LEAVE_WITH = words('security|guard|watchman|neighbou?rs?|padosi|reception|gate pe|at the gate|brother|bhai ko|wife', 'गार्ड|पड़ोसी|पडोसी|वॉचमैन|செக்யூரிட்டி|பக்கத்து வீட்டு');
const WHO = words(
  "who (?:are|r|is|s) (?:you|this|u)|who's this|kaun (?:ho|hai|bol|hain)|kon (?:ho|hai)|aap kaun|tum kaun|which (?:order|company|parcel|product)|what (?:order|parcel|product|item)|kaun ?sa (?:order|parcel)|kya order|kis cheez|kya hai (?:yeh|ye|isme)|is this (?:real|genuine|legit|a? ?(?:scam|fraud))|scam|fraud|how much|kitna|kitne|amount|yaar (?:neenga|ithu|pesurathu)|enna order|evlo",
  'कौन (?:हो|है|हैं|बोल)|आप कौन|कौन सा ऑर्डर|क्या ऑर्डर|कितन|धोखा|யார் (?:நீங்கள்|இது|நீங்க|பேசுவது)|என்ன ஆர்டர்|எந்த ஆர்டர்|எவ்வளவு|மோசடி');
const STATUS = words(
  "where(?:'s| is) (?:my |the )?(?:order|parcel|package|delivery|it)|status|track\\p{L}*|when (?:will|is|are) (?:\\p{L}+ ){0,4}(?:come|arrive|deliver\\p{L}*|reach|coming)|kab (?:aayega|ayega|aaega|milega|tak)|kaha(?:n)? (?:hai|pahuncha)|enga irukku|eppo (?:varum|vaarum)",
  'कब (?:आएगा|आयेगा|मिलेगा|तक)|कहाँ है|कहां है|எங்கே|எப்போ வரும்|எப்போது வரும்');
const OFF_TOPIC = words(
  "cricket|(?:the |aaj )?match(?: score| kaun)|match|score|weather|joke|movies?|films?|songs?|recommend|suggest|(?:accha|acha|good|best) (?:phone|mobile|laptop)|politics|election|recipe|news|girlfriend|poem|horoscope|ipl",
  'मैच|मौसम|क्रिकेट|चुटकुला|फिल्म|गाना|अच्छा फोन|மேட்ச்|வானிலை|கிரிக்கெட்|சினிமா|பாட்டு|நல்ல போன்');
const THANKS = words('thanks|thank you|thankyou|thx|ty|shukriya|dhanyavaa?d|nandri|great|cool|nice', 'धन्यवाद|शुक्रिया|நன்றி');
const HELLO = /^(?:hi|hello|hey|hii+|namaste|namaskar|vanakkam|नमस्ते|नमस्कार|வணக்கம்|good (?:morning|afternoon|evening))[\s!.,]*$/iu;

const YES = /^(?:\W*)(?:yes|yeah|yep|yup|ya|yaa|y|ok|okay|okey|k|sure|correct|right|confirm(?:ed)?|agreed|fine|perfect|absolutely|go ahead|done|ho gaya|haan?|haa|hn|han|ha|ji|jee|sahi|theek|thik|bilkul|pakka|kar do|aama|aamaam|aam|seri|sari|हाँ|हां|हा|जी|ठीक|सही|बिल्कुल|पक्का|कर दो|ஆம்|ஆமா|ஆமாம்|சரி)(?!\p{L})|^\s*(?:👍|✅|👌|🙏)|(?<!\p{L})(?:yes|haan|sahi hai|theek hai|that's (?:right|correct|fine)|no (?:problem|issues?))(?!\p{L})|सही है|ठीक है|சரிதான்/iu;
const NO = /^(?:\W*)(?:no|nope|nah|na|nahi|nahin|nhi|not (?:correct|right|this|that|ok|okay)|wrong|incorrect|galat|wait|illai|illa|नहीं|नही|ना|गलत|இல்லை|இல்ல|தவறு)(?!\p{L})|^\s*👎|(?<!\p{L})(?:that's wrong|not correct|not right|galat hai|sahi nahi|theek nahi)(?!\p{L})|सही नहीं|गलत है|சரியில்லை/iu;

/**
 * Turns one message into facts. It never decides what to do; agent.js does.
 * ctx: { now, lang, expecting, awaitingYes }
 */
export function understand(raw: string, ctx: { now: number; lang: Lang; expecting?: Expecting }): Understanding {
  const text = tidy(raw);
  const when = readWhen(text, ctx.now);
  const { rest } = when;
  const is = (re: RegExp) => re.test(rest);

  const p: Understanding = {
    lang: detectLanguage(text, ctx.lang),
    optOut: OPT_OUT_EXACT.test(text) || is(OPT_OUT) || /(?<!\p{L})STOP(?!\p{L})(?!\s+(?:DELIVERY|WAST|THE|MY|THIS))/u.test(mixedCase(text)),
    abuse: is(ABUSE),
    money: is(MONEY),
    paid: is(PAID),
    human: false,
    who: is(WHO),
    status: is(STATUS),
    thanks: is(THANKS),
    hello: HELLO.test(text),
    offTopic: is(OFF_TOPIC),
    date: when.date, slot: when.slot, anytime: when.anytime, deniedDay: when.deniedDay,
    notes: [], notOrdered: false, refuse: false, cash: false, online: false, want: false, address: null,
    addressWrong: false, lineWrong: false, addressOk: false, no: false, yes: false, empty: false, long: false,
  };

  // "Call me before you come" is a note for the courier, not a request for a person.
  if (is(CALL_FIRST) && /call|phone|ring|कॉल|फोन|அழை|போன்|coming|deliver|aane|आने|munnadi|முன்/iu.test(rest)) p.notes.push('Call before arriving');
  else p.human = is(HUMAN);
  if (is(LEAVE_WITH) && is(DELIVER)) p.notes.push('Customer mentioned handing over to someone else; see chat');

  if (p.offTopic && !is(DELIVER) && !is(ADDRESS_HINT)) {
    p.date = p.slot = null; // "aaj match kaun jeeta" is not a request for today
    p.anytime = false;
  } else p.offTopic = false;

  const keep = is(KEEP);
  const withoutKeep = rest.replace(new RegExp(KEEP.source, 'giu'), ' ');
  p.notOrdered = !keep && is(NOT_ORDERED);
  p.refuse = p.notOrdered || (REFUSE.test(withoutKeep.replace(new RegExp(MONEY.source, 'giu'), ' ')) && !(p.human && !keep && /call me back/i.test(rest)));
  // "Don't want it today, send it tomorrow": the new day wins.
  if (p.refuse && !p.notOrdered && (p.date || p.slot) && is(DELIVER) && !/cancel|रद्द|ரத்து/iu.test(withoutKeep)) p.refuse = false;
  p.cash = is(CASH) && !NO_CASH.test(rest);
  p.online = !p.cash && !p.paid && !p.refuse && is(ONLINE);
  p.want = keep || (!p.refuse && is(WANT));

  const address = p.optOut || p.offTopic ? null : readAddress(text, { expecting: ctx.expecting });
  p.address = address && !(p.refuse && !address.pincode) ? address : null;
  p.addressWrong = /(?:address|addr|pata|pincode|pin).{0,20}(?:wrong|galat|incorrect|change|update|badal)|(?:wrong|change|update|new|different) (?:\p{L}+ )?(?:address|pincode)|पता.{0,10}(?:गलत|बदल)|முகவரி.{0,8}(?:தவறு|மாற்ற)/iu.test(rest);

  p.lineWrong = p.addressWrong && /address|addr|pata|पता|முகவரி/iu.test(rest);
  p.addressOk = /(?:address|pata) (?:is |to |toh |bilkul |ekdum )*(?:correct|right|fine|same|sahi|theek|ok)|same address|पता (?:तो |बिल्कुल )?(?:सही|ठीक)|முகவரி (?:சரி|அதே)/iu.test(rest) && !p.addressWrong;

  const no = NO.test(rest);
  p.no = no && !/^\W*no (?:problem|issues?)/i.test(rest);
  p.yes = !p.no && YES.test(rest) && !/(?<!\p{L})(?:not|nahi|nahin|nhi|galat|wrong|illai)(?!\p{L})|नहीं|गलत|இல்லை|தவறு/iu.test(rest);
  if (p.refuse) p.yes = false;

  p.empty = !(p.optOut || p.abuse || p.money || p.paid || p.human || p.who || p.status || p.thanks || p.hello || p.offTopic ||
    p.date || p.slot || p.anytime || p.refuse || p.cash || p.online || p.want || p.address || p.addressWrong || p.addressOk || p.yes || p.no || p.notes.length || p.deniedDay);
  p.long = text.split(' ').length >= 14 && !p.address;
  return p;
}

const ADDRESS_HINT = words('address|pincode|landmark|flat|sector', 'पता|முகவரி');

// Only treat "STOP" as shouting for opt-out when the rest is not all capitals.
const mixedCase = (text: string) => (/[a-z\u0900-\u0bff]/.test(text) || text.split(' ').length <= 3 ? text : text.toLowerCase());
