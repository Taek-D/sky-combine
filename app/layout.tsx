import type { Metadata, Viewport } from 'next';
import SwRegister from '@/components/SwRegister';
import { display } from '@/lib/fonts';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sky Combine',
  description: 'A 90-second esports combine for event booths. Four drills, one player card, an offline live leaderboard.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#060c18' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={display.variable}>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
