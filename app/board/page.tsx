import Board from '@/components/Board';
import type { Viewport } from 'next';

export const metadata = { title: 'Sky Combine · Leaderboard' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false };

export default function BoardPage() {
  return <Board />;
}
