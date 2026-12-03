import { readFile } from "node:fs/promises";
import path from "node:path";
import { getInitials, type ClaimOutcome, type ConfidenceLevel } from "@/lib/subjects";

export const OG_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const OG_HEADERS = {
  "Cache-Control": "public, max-age=3600",
  "Access-Control-Allow-Origin": "*",
} as const;

export const OG_COLORS = {
  bg: "#FFFFFF",
  tray: "#FAFAFA",
  trayBorder: "#EDEDED",
  cardBorder: "#EFEFEF",
  hairline: "#F0F0F0",
  inkPrimary: "#1C1C1C",
  inkSecondary: "#4A4A4A",
  inkMuted: "#6B6B6B",
  inkFaint: "#8A8A8A",
  green: "#18794E",
  greenHalo: "rgba(24, 121, 78, 0.18)",
  neutral: "#737373",
  amber: "#B45309",
  grey: "#BDBDBD",
  lowConf: "#A3A3A3",
} as const;

interface LoadedInterFonts {
  regular: ArrayBuffer;
  medium: ArrayBuffer;
}

let fontCache: Promise<LoadedInterFonts> | null = null;

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength
  ) as ArrayBuffer;
}

export function loadInterFonts(): Promise<LoadedInterFonts> {
  if (!fontCache) {
    const fontsDir = path.join(process.cwd(), "src", "app", "api", "og", "fonts");
    fontCache = Promise.all([
      readFile(path.join(fontsDir, "Inter-Regular.ttf")),
      readFile(path.join(fontsDir, "Inter-Medium.ttf")),
    ]).then(([regular, medium]) => ({
      regular: toArrayBuffer(regular),
      medium: toArrayBuffer(medium),
    }));
  }
  return fontCache;
}

export function getInterFontOptions(fonts: LoadedInterFonts) {
  return [
    {
      name: "Inter",
      data: fonts.regular,
      weight: 400 as const,
      style: "normal" as const,
    },
    {
      name: "Inter",
      data: fonts.medium,
      weight: 500 as const,
      style: "normal" as const,
    },
  ];
}

function detectImageMime(bytes: Buffer, fallbackExt: string): string {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (fallbackExt === ".png") return "image/png";
  return "image/jpeg";
}

export async function loadAvatarDataUri(avatarPath: string | null): Promise<string | null> {
  if (!avatarPath) return null;
  try {
    const cleanRel = avatarPath.replace(/^\/+/, "");
    const absPath = path.join(process.cwd(), "public", cleanRel);
    const bytes = await readFile(absPath);
    const mime = detectImageMime(bytes, path.extname(absPath).toLowerCase());
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export function getOgScoreColor(
  score: number,
  confidence: ConfidenceLevel = "high"
): string {
  if (confidence === "low") return OG_COLORS.lowConf;
  if (score >= 75) return OG_COLORS.green;
  if (score >= 65) return OG_COLORS.neutral;
  return OG_COLORS.amber;
}

export function getOgOutcomeMeta(outcome: ClaimOutcome): {
  label: string;
  color: string;
} {
  switch (outcome) {
    case "true":
      return { label: "Resolved true", color: OG_COLORS.green };
    case "mostly_true":
      return { label: "Mostly true", color: OG_COLORS.green };
    case "mixed":
      return { label: "Mixed", color: OG_COLORS.neutral };
    case "mostly_false":
      return { label: "Mostly false", color: OG_COLORS.amber };
    case "false":
      return { label: "Resolved false", color: OG_COLORS.amber };
  }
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

export function OgBrandMark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
      <svg width="22" height="22" viewBox="0 0 20 20" fill="none">
        <circle
          cx="10"
          cy="10"
          r="8.25"
          fill="none"
          stroke={OG_COLORS.inkPrimary}
          strokeWidth="1.6"
        />
        <path
          d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z"
          fill={OG_COLORS.inkPrimary}
        />
      </svg>
      <span
        style={{
          fontSize: "20px",
          fontWeight: 500,
          letterSpacing: "-0.015em",
          lineHeight: "24px",
          color: OG_COLORS.inkPrimary,
        }}
      >
        opencred
      </span>
    </div>
  );
}

export function OgXMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path
        d="M18.2 2.25h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9.1L.9 2.25h7l4.8 6.4 5.5-6.4Zm-1.2 18h1.9L7.1 4.15H5.1l11.9 16.1Z"
        fill={OG_COLORS.inkPrimary}
      />
    </svg>
  );
}

export function OgScoreRing({
  score,
  confidence = "high",
  size = 20,
}: {
  score: number;
  confidence?: ConfidenceLevel;
  size?: number;
}) {
  const color = getOgScoreColor(score, confidence);
  const isLow = confidence === "low";
  const isMedium = confidence === "medium";

  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeDasharray={isMedium || isLow ? "2.45 1.87" : undefined}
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

export function OgAvatar({
  src,
  name,
  size,
}: {
  src: string | null;
  name: string;
  size: number;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: "9999px",
          objectFit: "cover",
          border: "1px solid rgba(0,0,0,0.08)",
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "9999px",
        backgroundColor: "#F3F4F6",
        border: "1px solid rgba(0,0,0,0.08)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: `${Math.round(size * 0.36)}px`,
        fontWeight: 500,
        color: OG_COLORS.inkMuted,
        flexShrink: 0,
      }}
    >
      {getInitials(name)}
    </div>
  );
}
