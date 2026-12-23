// The demo chat on the sign-in page. The wording is the agent's own
// (backend/src/agent/replies.ts), without dates.
export type DemoLang = 'en' | 'hinglish' | 'hi' | 'ta';

export const TALKS: Record<DemoLang, { label: string; turns: string[] }> = {
  en: { label: 'English', turns: ['Hi Asha! 👋 This is the Dellivery assistant for Plum. We tried to deliver your Kurta but could not reach you.\nWhich day and time suits you?', 'Tomorrow evening please', 'Please confirm:\n• Delivery: tomorrow, evening\nIs this correct? Reply YES to confirm.', 'Yes', 'Done! ✅ Your delivery is booked for tomorrow, evening. Please keep your phone on.'] },
  hinglish: { label: 'Hinglish', turns: ['Hi Asha! 👋 Main Plum ke liye Dellivery assistant hoon. Hum aapka Kurta deliver karne aaye the, par aapse baat nahi ho paayi.\nKis din aur kis time aayein?', 'Kal shaam ko bhej do', 'Confirm kijiye:\n• Delivery: kal, shaam\nKya yeh sahi hai? Confirm karne ke liye HAAN likhiye.', 'Haan', 'Ho gaya! ✅ Aapki delivery kal, shaam ke liye book hai. Phone on rakhiyega.'] },
  hi: { label: 'हिंदी', turns: ['नमस्ते Asha जी! 👋 मैं Plum के लिए Dellivery सहायक हूँ। हम आपका Kurta देने आए थे, लेकिन आपसे संपर्क नहीं हो पाया।\nकिस दिन और किस समय आएँ?', 'कल शाम को भेज दीजिए', 'कृपया पुष्टि कीजिए:\n• डिलीवरी: कल, शाम\nक्या यह सही है? पुष्टि के लिए हाँ लिखिए।', 'हाँ', 'हो गया! ✅ आपकी डिलीवरी कल, शाम के लिए बुक है। कृपया फ़ोन चालू रखें।'] },
  ta: { label: 'தமிழ்', turns: ['வணக்கம் Asha! 👋 நான் Plum நிறுவனத்துக்கான Dellivery உதவியாளர். உங்கள் Kurta கொடுக்க வந்தோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை.\nஎந்த நாள், எந்த நேரம் வரலாம்?', 'நாளை மாலை வாருங்கள்', 'உறுதிப்படுத்துங்கள்:\n• டெலிவரி: நாளை, மாலை\nஇது சரியா? உறுதிப்படுத்த ஆம் என்று அனுப்புங்கள்.', 'ஆம்', 'முடிந்தது! ✅ உங்கள் டெலிவரி நாளை, மாலை பதிவு செய்யப்பட்டது. உங்கள் போனை ஆன் செய்து வையுங்கள்.'] },
};
