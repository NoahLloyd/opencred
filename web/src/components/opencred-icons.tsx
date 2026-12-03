import type { ConfidenceLevel } from "@/lib/subjects";

export function OpencredLogoMark({
  size = 18,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle
        cx="10"
        cy="10"
        r="8.25"
        fill="none"
        stroke="#1C1C1C"
        strokeWidth="1.6"
      />
      <path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill="#1C1C1C" />
    </svg>
  );
}

export function SearchIcon({
  size = 13,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle
        cx="7"
        cy="7"
        r="4.75"
        fill="none"
        stroke="#8A8A8A"
        strokeWidth="1.5"
      />
      <path
        d="M10.6 10.6L13.5 13.5"
        fill="none"
        stroke="#8A8A8A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function GitHubIcon({
  size = 16,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.6 3 8.6 7.2 10 .5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.4-3.5-1.4-.5-1.2-1.2-1.5-1.2-1.5-1-.7.1-.7.1-.7 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.5 1.1 3.1.9.1-.7.4-1.1.7-1.4-2.3-.3-4.8-1.2-4.8-5.2 0-1.1.4-2.1 1.1-2.8-.1-.3-.5-1.3.1-2.8 0 0 .9-.3 2.9 1.1a10 10 0 0 1 5.2 0c2-1.4 2.9-1.1 2.9-1.1.6 1.4.2 2.5.1 2.8.7.7 1.1 1.7 1.1 2.8 0 4-2.5 4.9-4.8 5.2.4.3.7 1 .7 1.9v2.9c0 .3.2.6.7.5 4.2-1.4 7.2-5.4 7.2-10C22.5 6.2 17.8 1.5 12 1.5Z"
        fill="#1C1C1C"
      />
    </svg>
  );
}

export function XWordmarkIcon({
  size = 26,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-label="X"
      role="img"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M18.2 2.25h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9.1L.9 2.25h7l4.8 6.4 5.5-6.4Zm-1.2 18h1.9L7.1 4.15H5.1l11.9 16.1Z"
        fill="#1C1C1C"
      />
    </svg>
  );
}

export function ChromeIcon({
  size = 16,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle cx="12" cy="12" r="5.455" fill="#FFFFFF" />
      <path
        d="M12 6.545H22.688A12 12 0 0 0 1.932 5.472L7.276 14.728A5.455 5.455 0 0 1 12 6.545Z"
        fill="#EA4335"
      />
      <path
        d="M1.932 5.472A12 12 0 0 0 11.38 23.984L16.724 14.728A5.455 5.455 0 0 1 7.276 14.728Z"
        fill="#34A853"
      />
      <path
        d="M11.38 23.984A12 12 0 0 0 22.688 6.545H12A5.455 5.455 0 0 1 16.724 14.728Z"
        fill="#FBBC05"
      />
      <circle cx="12" cy="12" r="4.364" fill="#4285F4" />
    </svg>
  );
}

export function AgentClusterIcons({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center w-[46px] ${className}`}
      aria-hidden="true"
    >
      <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-white bg-[#FBF3EE]">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"
            fill="none"
            stroke="#D97757"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="relative -ml-[4px] inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-white bg-[#F3F3F3]">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
          <path
            d="M5 7l5 5-5 5M13 18h7"
            fill="none"
            stroke="#1C1C1C"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="relative -ml-[4px] inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-white bg-[#EEF3FE]">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 1.5C12 8 16 12 22.5 12C16 12 12 16 12 22.5C12 16 8 12 1.5 12C8 12 12 8 12 1.5Z"
            fill="#4F7CF0"
          />
        </svg>
      </span>
    </span>
  );
}

export type AgentBrand = "claude" | "codex" | "gemini";

export function AgentMonoIcon({
  brand,
  size = 13,
}: {
  brand: AgentBrand;
  size?: number;
}) {
  if (brand === "claude") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3L5.3 18.7"
          fill="none"
          stroke="#8A8A8A"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (brand === "codex") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M4 6.5l5.5 5.5L4 17.5M12.5 18.5H20"
          fill="none"
          stroke="#8A8A8A"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 1.5C12 8 16 12 22.5 12C16 12 12 16 12 22.5C12 16 8 12 1.5 12C8 12 12 8 12 1.5Z"
        fill="#8A8A8A"
      />
    </svg>
  );
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function scorePiePath(score: number): string {
  const share = Math.max(0.06, Math.min(0.999, score / 100));
  const angle = share * 2 * Math.PI;
  const x = roundCoord(7 + 3.5 * Math.sin(angle));
  const y = roundCoord(7 - 3.5 * Math.cos(angle));
  return `M7 7V3.5A3.5 3.5 0 ${share > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

export function getLightScoreColor(
  score: number,
  confidence: ConfidenceLevel = "high"
): string {
  if (confidence === "low") return "#A3A3A3";
  if (score >= 75) return "#18794E";
  if (score >= 65) return "#737373";
  return "#B45309";
}

export function LightScoreRing({
  score,
  confidence = "high",
  size = 14,
  className = "",
}: {
  score: number;
  confidence?: ConfidenceLevel;
  size?: number;
  className?: string;
}) {
  const color = getLightScoreColor(score, confidence);
  const isLow = confidence === "low";
  const isMedium = confidence === "medium";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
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
        pathLength={isMedium || isLow ? 16 : undefined}
        strokeDasharray={isMedium || isLow ? "1.15 0.85" : undefined}
        strokeDashoffset={isMedium || isLow ? 0.5 : undefined}
        strokeOpacity={isLow ? 0.65 : isMedium ? 0.9 : 1}
      />
      {!isLow &&
        (score >= 99.5 ? (
          <circle
            cx="7"
            cy="7"
            r="3.5"
            fill={color}
            fillOpacity={isMedium ? 0.82 : 1}
          />
        ) : (
          <path
            d={scorePiePath(score)}
            fill={color}
            fillOpacity={isMedium ? 0.82 : 1}
          />
        ))}
    </svg>
  );
}
