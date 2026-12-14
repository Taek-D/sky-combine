import type { DrillId } from '@/lib/engine/types';

const AXES: { id: DrillId; label: string; angle: number }[] = [
  { id: 'reflex', label: 'REFLEX', angle: -90 },
  { id: 'flick', label: 'FLICK', angle: 0 },
  { id: 'track', label: 'TRACK', angle: 90 },
  { id: 'call', label: 'CALL', angle: 180 },
];

function pt(angleDeg: number, r: number, c: number) {
  const a = (angleDeg * Math.PI) / 180;
  return [c + Math.cos(a) * r, c + Math.sin(a) * r];
}

export default function Radar({ scores, size = 300 }: { scores: Record<DrillId, number>; size?: number }) {
  const c = size / 2;
  const R = size / 2 - 46;
  const rings = [0.25, 0.5, 0.75, 1];
  const poly = AXES.map((a) => pt(a.angle, (R * Math.max(0.03, scores[a.id])) / 1000, c).join(',')).join(' ');
  return (
    <svg className="radar" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Skill profile">
      {rings.map((k) => (
        <polygon key={k} points={AXES.map((a) => pt(a.angle, R * k, c).join(',')).join(' ')} className="radar-ring" />
      ))}
      {AXES.map((a) => {
        const [x, y] = pt(a.angle, R, c);
        const [lx, ly] = pt(a.angle, R + 26, c);
        return (
          <g key={a.id}>
            <line x1={c} y1={c} x2={x} y2={y} className="radar-axis" />
            <text x={lx} y={ly} className="radar-label" textAnchor="middle" dominantBaseline="middle">
              {a.label}
            </text>
          </g>
        );
      })}
      <polygon points={poly} className="radar-shape" style={{ transformOrigin: `${c}px ${c}px` }} />
    </svg>
  );
}
