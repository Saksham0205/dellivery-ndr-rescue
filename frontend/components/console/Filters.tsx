'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { LANGS, REASONS } from '@/lib/labels';
import { Icon } from '../Icon';

export const NO_FILTERS = { q: '', reason: '', lang: '', brand: '' };
export type FilterValues = typeof NO_FILTERS;

export function Filters({ value, onChange }: { value: FilterValues; onChange: (value: FilterValues) => void }) {
  const [brands, setBrands] = useState<string[]>([]);
  useEffect(() => {
    api<{ name: string }[]>('GET', '/ops/brands').then((all) => setBrands(all.map((b) => b.name)), () => {});
  }, []);
  const choice = (name: 'reason' | 'lang' | 'brand', label: string, all: string, options: [string, string][]) => (
    <select name={name} aria-label={label} value={value[name]} onChange={(e) => onChange({ ...value, [name]: e.target.value })}>
      <option value="">{all}</option>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  );
  return (
    <form className="filters" id="filters" onSubmit={(e) => e.preventDefault()}>
      <div className="search">
        <Icon name="search" />
        <input name="q" type="search" placeholder="Search name or tracking number" aria-label="Search shipments" value={value.q} onChange={(e) => onChange({ ...value, q: e.target.value })} />
      </div>
      {choice('reason', 'Failure reason', 'All reasons', Object.entries(REASONS))}
      {choice('lang', 'Language', 'All languages', Object.entries(LANGS))}
      {choice('brand', 'Brand', 'All brands', brands.map((b) => [b, b]))}
      {Object.values(value).some(Boolean) && <button type="button" className="quiet" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
    </form>
  );
}
