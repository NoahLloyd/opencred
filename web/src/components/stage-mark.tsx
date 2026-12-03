import {
  type ClaimOutcome,
  getOutcomeTone,
  getScoreTone,
  TONE_HEX,
} from "@/lib/subjects";

interface StageMarkProps {
  variant?: "brand" | "score" | "outcome";
  score?: number;
  outcome?: ClaimOutcome;
  size?: number;
  className?: string;
}

function pie(share: number): string {
  const clamped = Math.max(0.06, Math.min(0.999, share));
  const angle = clamped * 2 * Math.PI;
  const x = round(7 + 3.5 * Math.sin(angle));
  const y = round(7 - 3.5 * Math.cos(angle));
  return `M7 7V3.5A3.5 3.5 0 ${clamped > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function StageMark({
  variant = "score",
  score,
  outcome,
  size = 14,
  className = "",
}: StageMarkProps) {
  if (variant === "brand") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 14 14"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <circle
          cx="7"
          cy="7"
          r="5.5"
          fill="none"
          stroke="#F4F4F6"
          strokeWidth="1.5"
        />
        <path d={pie(0.75)} fill="#F4F4F6" />
      </svg>
    );
  }

  if (variant === "outcome" && outcome) {
    const color = TONE_HEX[getOutcomeTone(outcome)];
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 14 14"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <circle
          cx="7"
          cy="7"
          r="5.5"
          fill="none"
          stroke={color}
          strokeWidth="1.5"
        />
        {outcome === "true" && <circle cx="7" cy="7" r="3.5" fill={color} />}
        {outcome === "mostly_true" && <path d={pie(0.75)} fill={color} />}
        {outcome === "mixed" && <path d={pie(0.5)} fill={color} />}
        {outcome === "mostly_false" && <path d={pie(0.25)} fill={color} />}
        {outcome === "false" && (
          <path
            d="M5.2 5.2l3.6 3.6M8.8 5.2l-3.6 3.6"
            fill="none"
            stroke={color}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        )}
      </svg>
    );
  }

  const numericScore = score ?? 0;
  const color = TONE_HEX[getScoreTone(numericScore)];
  const share = numericScore / 100;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
      />
      {share >= 0.995 ? (
        <circle cx="7" cy="7" r="3.5" fill={color} />
      ) : (
        <path d={pie(share)} fill={color} />
      )}
    </svg>
  );
}
