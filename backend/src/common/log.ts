// Structured logs. Long numbers are masked as a last line of defence.
export const maskDigits = (text: string) => text.replace(/\d(?:[\s-]?\d){4,}/g, '[NUMBER]');

export function log(event: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const safe = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'string' ? maskDigits(v) : v]));
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...safe }));
}
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
