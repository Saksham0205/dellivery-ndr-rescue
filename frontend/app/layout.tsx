import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './styles/base.css';

export const metadata: Metadata = { title: 'NDR Rescue', icons: { icon: '/icon.svg' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
