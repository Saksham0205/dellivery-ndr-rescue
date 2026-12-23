const INDIA = 'Asia/Kolkata';

export const count = (n: number) => n.toLocaleString('en-IN');
export const rupees = (n: number) => `₹${n.toFixed(2)}`;
export const dateTime = (at: string) =>
  new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: INDIA });

export function ago(at: string) {
  const minutes = Math.max(0, (Date.now() - Date.parse(at)) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: INDIA });
}

export function duration(seconds: number) {
  if (seconds < 1) return '<1 s';
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}
