'use client';

import { useEffect, useRef, useState } from 'react';
import { nextTier, tierIndex } from '@/lib/feel';

const COUNT_MS = 1200;

/**
 * Player-card total: counts up from 0, then the tier stamps in.
 * The real number is in a visually hidden element from the first frame (screen readers, tests).
 * With reduced motion everything shows at once.
 */
export default function ScoreReveal({
  total,
  tier,
  reduced,
  onTick,
  onReveal,
}: {
  total: number;
  tier: string;
  reduced: boolean;
  onTick?: () => void;
  onReveal?: (tierIdx: number) => void;
}) {
  const [shown, setShown] = useState(reduced ? total : 0);
  const [revealed, setRevealed] = useState(reduced);
  const cb = useRef({ onTick, onReveal });
  cb.current = { onTick, onReveal };

  useEffect(() => {
    if (reduced) {
      setShown(total);
      setRevealed(true);
      return;
    }
    setShown(0);
    setRevealed(false);
    let raf = 0;
    let lastTick = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / COUNT_MS);
      setShown(Math.round(total * (1 - Math.pow(1 - k, 3))));
      if (t - lastTick > 70 && k < 0.95) {
        lastTick = t;
        cb.current.onTick?.();
      }
      if (k < 1) raf = requestAnimationFrame(step);
      else {
        setRevealed(true);
        cb.current.onReveal?.(tierIndex(total));
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [total, reduced]);

  const next = nextTier(total);
  const idx = tierIndex(total);
  return (
    <div className="score-reveal">
      <span className="sr-only" data-testid="total">
        {total}
      </span>
      <div className="total" aria-hidden="true">
        {shown}
      </div>
      <div className={`tier tier-${idx}${revealed ? ' revealed' : ''}`} data-testid="tier">
        {tier.toUpperCase()}
      </div>
      <div className={`next-tier${revealed ? ' revealed' : ''}`}>
        {next ? `${next.need} more for ${next.name.toUpperCase()}` : 'TOP TIER'}
      </div>
    </div>
  );
}
