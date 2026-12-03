import {
  type ConfidenceLevel,
  getScoreTone,
  TONE_BG_CLASS,
} from "@/lib/subjects";

interface ScoreBarProps {
  score: number;
  confidence?: ConfidenceLevel;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CONFIG = {
  sm: {
    gap: "gap-[2px]",
    pill: "h-[11px] w-[3px] rounded-full",
  },
  md: {
    gap: "gap-[3px]",
    pill: "h-[13px] w-[3.5px] rounded-full",
  },
  lg: {
    gap: "gap-[3px]",
    pill: "h-[16px] w-[4px] rounded-full",
  },
} as const;

export function ScoreBar({
  score,
  confidence = "high",
  size = "md",
  className = "",
}: ScoreBarProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const filledCount = Math.max(0, Math.min(10, Math.round(clamped / 10)));
  const fillClass = TONE_BG_CLASS[getScoreTone(clamped)];
  const config = SIZE_CONFIG[size];
  const isMedium = confidence === "medium";

  return (
    <div
      className={`inline-flex items-center ${config.gap} ${className}`}
      aria-hidden="true"
    >
      {Array.from({ length: 10 }, (_, idx) => (
        <span
          key={idx}
          className={`${config.pill} ${
            idx < filledCount
              ? `${fillClass} ${isMedium ? "opacity-[0.86]" : ""}`
              : "bg-white/[0.11]"
          }`}
        />
      ))}
    </div>
  );
}
