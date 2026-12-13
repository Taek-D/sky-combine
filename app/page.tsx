import Kiosk from '@/components/Kiosk';
import { display } from '@/lib/fonts';
import type { Viewport } from 'next';

export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false };

export default function Home() {
  return <Kiosk fontFamily={display.style.fontFamily} />;
}
