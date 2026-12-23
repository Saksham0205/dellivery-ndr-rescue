// The moving scene on the sign-in page: a delivery fails, the agent chats, the
// van comes back. The wording is the agent's own (src/i18n.js), without dates.
const $ = (id) => document.getElementById(id);
const TALKS = {
  en: { label: 'English', turns: ['Hi Asha! 👋 This is the Dellivery assistant for Plum. We tried to deliver your Kurta but could not reach you.\nWhich day and time suits you?', 'Tomorrow evening please', 'Please confirm:\n• Delivery: tomorrow, evening\nIs this correct? Reply YES to confirm.', 'Yes', 'Done! ✅ Your delivery is booked for tomorrow, evening. Please keep your phone on.'] },
  hinglish: { label: 'Hinglish', turns: ['Hi Asha! 👋 Main Plum ke liye Dellivery assistant hoon. Hum aapka Kurta deliver karne aaye the, par aapse baat nahi ho paayi.\nKis din aur kis time aayein?', 'Kal shaam ko bhej do', 'Confirm kijiye:\n• Delivery: kal, shaam\nKya yeh sahi hai? Confirm karne ke liye HAAN likhiye.', 'Haan', 'Ho gaya! ✅ Aapki delivery kal, shaam ke liye book hai. Phone on rakhiyega.'] },
  hi: { label: 'हिंदी', turns: ['नमस्ते Asha जी! 👋 मैं Plum के लिए Dellivery सहायक हूँ। हम आपका Kurta देने आए थे, लेकिन आपसे संपर्क नहीं हो पाया।\nकिस दिन और किस समय आएँ?', 'कल शाम को भेज दीजिए', 'कृपया पुष्टि कीजिए:\n• डिलीवरी: कल, शाम\nक्या यह सही है? पुष्टि के लिए हाँ लिखिए।', 'हाँ', 'हो गया! ✅ आपकी डिलीवरी कल, शाम के लिए बुक है। कृपया फ़ोन चालू रखें।'] },
  ta: { label: 'தமிழ்', turns: ['வணக்கம் Asha! 👋 நான் Plum நிறுவனத்துக்கான Dellivery உதவியாளர். உங்கள் Kurta கொடுக்க வந்தோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை.\nஎந்த நாள், எந்த நேரம் வரலாம்?', 'நாளை மாலை வாருங்கள்', 'உறுதிப்படுத்துங்கள்:\n• டெலிவரி: நாளை, மாலை\nஇது சரியா? உறுதிப்படுத்த ஆம் என்று அனுப்புங்கள்.', 'ஆம்', 'முடிந்தது! ✅ உங்கள் டெலிவரி நாளை, மாலை பதிவு செய்யப்பட்டது. உங்கள் போனை ஆன் செய்து வையுங்கள்.'] },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const HUB = 9; // where the van waits, as % of the road, clear of the icons
const HOME = 89;
let run = 0; // a newer run makes every older one stop
let lang = 'en';
let paused = false;

/** Waits, holding still while paused. Resolves to false once this run is out of date. */
async function wait(ms, mine) {
  for (let left = ms; left > 0; left -= paused ? 0 : 100) {
    await new Promise((r) => setTimeout(r, 100));
    if (mine !== run) return false;
  }
  return mine === run;
}
function route(step, at, trip, text) {
  const box = $('route');
  box.dataset.step = step;
  box.style.setProperty('--at', at);
  box.style.setProperty('--trip', `${calm.matches ? 0 : trip}ms`);
  $('route-text').textContent = text;
}
function bubble(text, mine) {
  $('demo-log').append(Object.assign(document.createElement('div'), { className: mine ? 'me' : '', textContent: text }));
}
function typing(on) {
  $('demo-log').querySelector('.typing')?.remove();
  if (!on) return;
  const dots = Object.assign(document.createElement('div'), { className: 'typing' });
  dots.append(...[1, 2, 3].map(() => document.createElement('i')));
  $('demo-log').append(dots);
}

async function play(only) {
  const mine = ++run;
  for (;;) {
    const { turns } = TALKS[lang];
    for (const b of $('demo-langs').children) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    $('demo-log').replaceChildren();
    if (!calm.matches) $('demo-log').append(Object.assign(document.createElement('p'), { textContent: 'The chat starts as soon as a delivery fails.' }));
    if (calm.matches) {
      turns.forEach((t, i) => bubble(t, i % 2 === 1));
      return route('done', HOME, 0, 'Delivered on the second attempt');
    }
    route('out', HUB, 0, 'Out for delivery');
    if (!(await wait(400, mine))) return;
    route('out', HOME, 1800, 'Out for delivery');
    if (!(await wait(1900, mine))) return;
    route('missed', HOME, 0, 'Nobody answered the door');
    if (!(await wait(1300, mine))) return;
    route('chat', HUB, 1500, 'Asking the customer for a better time');
    $('demo-log').replaceChildren();
    for (const [i, text] of turns.entries()) {
      const customer = i % 2 === 1;
      if (!customer) typing(true);
      if (!(await wait(customer ? 1900 : 900, mine))) return;
      typing(false);
      bubble(text, customer);
    }
    if (!(await wait(1200, mine))) return;
    route('out', HOME, 2200, 'Next evening, second attempt');
    if (!(await wait(2300, mine))) return;
    route('done', HOME, 0, 'Delivered on the second attempt');
    if (!(await wait(4500, mine))) return;
    if (!only) {
      const all = Object.keys(TALKS);
      lang = all[(all.indexOf(lang) + 1) % all.length];
    }
  }
}
function setPaused(value) {
  paused = value;
  $('demo-pause').textContent = paused ? 'Play' : 'Pause';
}

for (const [id, { label }] of Object.entries(TALKS)) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: label });
  button.dataset.lang = id;
  button.onclick = () => { lang = id; setPaused(false); play(true); };
  $('demo-langs').append(button);
}
$('demo-pause').onclick = () => setPaused(!paused);
const syncCalm = () => { $('demo-pause').hidden = calm.matches; };
syncCalm();
calm.addEventListener('change', () => { syncCalm(); if (!$('login').hidden) play(); });
$('show-password').onclick = () => {
  const field = $('login-form').password;
  const show = field.type === 'password';
  field.type = show ? 'text' : 'password';
  $('show-password').textContent = show ? 'Hide' : 'Show';
  $('show-password').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
};

let playing = false;
export function startScene() { if (!playing) { playing = true; play(); } }
export function stopScene() { playing = false; run++; }
