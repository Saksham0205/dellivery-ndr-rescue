export function Avatar({ name }: { name: string }) {
  const tint = [...name].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % 6;
  const initials = name.split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('');
  return <span className={`avatar t${tint}`} aria-hidden="true">{initials}</span>;
}
