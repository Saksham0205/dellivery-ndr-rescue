// India time. Dates are plain 'YYYY-MM-DD' strings.
const IST_MS = 5.5 * 3600e3;
const DAY_MS = 864e5;

export const istDate = (now: number, offset = 0) => new Date(now + IST_MS + offset * DAY_MS).toISOString().slice(0, 10);
export const istHour = (now: number) => new Date(now + IST_MS).getUTCHours();
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
export const dayOffset = (date: string, now: number) => Math.round((Date.parse(date) - Date.parse(istDate(now))) / DAY_MS);
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
