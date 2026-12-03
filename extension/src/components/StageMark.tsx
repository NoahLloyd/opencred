import { pieWedgePath, scoreColor, type SurfaceTheme } from '../lib/score';

interface StageMarkProps {
  score: number;
  size?: number;
  surface?: SurfaceTheme;
  colorOverride?: string;
}

export function StageMark({ score, size = 14, surface = 'dark', colorOverride }: StageMarkProps) {
  const color = colorOverride ?? scoreColor(score, surface);
  const share = Math.max(0, Math.min(1, score / 100));

  return (
    <svg
      viewBox="0 0 14 14"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle cx="7" cy="7" r="5.5" fill="none" stroke={color} strokeWidth="1.5" />
      {share >= 0.995 ? (
        <circle cx="7" cy="7" r="3.5" fill={color} stroke="none" />
      ) : share > 0.005 ? (
        <path d={pieWedgePath(share)} fill={color} stroke="none" />
      ) : null}
    </svg>
  );
}
