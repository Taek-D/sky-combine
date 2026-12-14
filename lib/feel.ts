import { TIERS } from './engine/scoring';

/**
 * Words and numbers for game feel: grades, streak pitch, next tier, "chase" line.
 * Pure functions, no DOM. None of this changes a score; it only describes one.
 */

export type GradeColor = 'amber' | 'green' | 'sky' | 'white' | 'dim';
export interface Grade {
  word: string;
  color: GradeColor;
}

/** One Reflex click. Scoring maps 160 ms to 1000 and 450 ms to 0. */
export function reflexGrade(ms: number): Grade {
  if (ms < 200) return { word: 'LIGHTNING', color: 'amber' };
  if (ms < 240) return { word: 'SHARP', color: 'green' };
  if (ms < 290) return { word: 'SOLID', color: 'sky' };
  if (ms < 350) return { word: 'OK', color: 'white' };
  return { word: 'SLOW', color: 'dim' };
}

/** A finished drill, 0..1000. */
export function drillGrade(score: number): Grade {
  if (score >= 900) return { word: 'ELITE', color: 'amber' };
  if (score >= 750) return { word: 'GREAT', color: 'green' };
  if (score >= 550) return { word: 'GOOD', color: 'sky' };
  if (score >= 350) return { word: 'OK', color: 'white' };
  return { word: 'WARMING UP', color: 'dim' };
}

/** Streak shout-outs every 5 in a row. */
export const STREAK_STEP = 5;
export function isStreakMilestone(streak: number): boolean {
  return streak >= STREAK_STEP && streak % STREAK_STEP === 0;
}

/** Hit sound rises one semitone per hit in a row, capped at an octave. */
export function streakSemitones(streak: number): number {
  return Math.max(0, Math.min(streak - 1, 12));
}

/** Points still needed for the next tier, or null at the top tier. */
export function nextTier(total: number): { name: string; need: number } | null {
  const above = [...TIERS].reverse().find((t) => t.min > total);
  return above ? { name: above.name, need: above.min - total } : null;
}

/** 0 = Rookie .. 3 = Franchise */
export function tierIndex(total: number): number {
  const ordered = [...TIERS].reverse();
  let i = 0;
  ordered.forEach((t, k) => {
    if (total >= t.min) i = k;
  });
  return i;
}

/**
 * One line that gives the player a number to beat. `topOther` is the best visible
 * score today from anyone else (null if nobody else played).
 */
export function chaseLine(total: number, rank: number, count: number, topOther: number | null): string | null {
  if (count <= 1 || topOther === null) return null;
  if (rank === 1) return `You're #1 today. The next player has to beat ${total}.`;
  // ties go to the earlier run, so taking #1 needs one point more
  const gap = topOther - total + 1;
  return `${gap} point${gap === 1 ? '' : 's'} to take #1 today.`;
}
