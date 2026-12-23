const ICONS = {
  parcel: 'm8 1.800 5.500 2.900v6.600L8 14.200l-5.500-2.900V4.700zM2.500 4.700 8 7.700l5.500-3M8 7.700v6.500', plus: 'M8 3.500v9M3.500 8h9', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zm3.600-1.400L14 14',
  exit: 'M6 2.500H3.500v11H6M7 8h6.500M11 5.500 13.500 8 11 10.500', list: 'M2.500 4h11M2.500 8h11M2.500 12h11', person: 'M8 7.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM3 13.500c.5-2.500 2.500-3.700 5-3.700s4.500 1.200 5 3.700',
  clock: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 5v3.200l2 1.300', check: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM5.500 8.200l1.800 1.700 3.300-3.700', block: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM3.800 3.800l8.400 8.400',
  archive: 'M2 3h12v3H2zM3 6v7h10V6M6.500 9h3', dashed: 'M6 2.300a6 6 0 0 1 4 0M13 4.700a6 6 0 0 1 1 3.800M12.200 12.300A6 6 0 0 1 9 14M5.500 13.500a6 6 0 0 1-3-3M2 7a6 6 0 0 1 1.200-2.700',
  sidebar: 'M3.500 2.500h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6.500 2.500v11',
  flask: 'M6 2v4.500L2.700 12.300A1.200 1.200 0 0 0 3.700 14h8.600a1.200 1.200 0 0 0 1-1.700L10 6.500V2M5 2h6M4.500 10h7', close: 'm4 4 8 8M12 4l-8 8', open: 'M9.500 2.500h4v4M13.500 2.500 7.500 8.500M11.500 9.500v4h-9v-9h4',
};
export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
