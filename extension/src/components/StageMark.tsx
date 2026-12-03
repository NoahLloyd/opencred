import { normalizeConfidence, pieWedgePath, scoreColor, type SurfaceTheme } from '../lib/score';
import type { ConfidenceLevel } from '../lib/types';

interface StageMarkProps {
  score: number;
  size?: number;
  surface?: SurfaceTheme;
  confidence?: ConfidenceLevel;
  colorOverride?: string;
}

export function StageMark({
  score,
  size = 14,
  surface = 'dark',
  confidence = 'high',
  colorOverride,
}: StageMarkProps) {
  const color = colorOverride ?? scoreColor(score, surface);
  const share = Math.max(0, Math.min(1, score / 100));
  const isMedium = normalizeConfidence(confidence) === 'medium';

  return (
    <svg
      viewBox="0 0 14 14"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        stroke={color}
        strokeWidth={isMedium ? 1.35 : 1.5}
        pathLength={isMedium ? 12 : undefined}
        strokeDasharray={isMedium ? '1.8 1.2' : undefined}
        strokeDashoffset={isMedium ? 0.9 : undefined}
        strokeLinecap={isMedium ? 'round' : undefined}
        strokeOpacity={isMedium ? 0.84 : undefined}
      />
      {share >= 0.995 ? (
        <circle
          cx="7"
          cy="7"
          r="3.5"
          fill={color}
          fillOpacity={isMedium ? 0.8 : undefined}
          stroke="none"
        />
      ) : share > 0.005 ? (
        <path
          d={pieWedgePath(share)}
          fill={color}
          fillOpacity={isMedium ? 0.8 : undefined}
          stroke="none"
        />
      ) : null}
    </svg>
  );
}
