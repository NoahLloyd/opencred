import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import {
  formatClaimType,
  formatOutcomeLabel,
  formatScore,
  formatYear,
  getInitials,
  getOrderedSubScores,
  getOutcomeTone,
  getScoreTone,
  pickFeaturedClaim,
  resolveSubjectParam,
  TONE_HEX,
} from "@/lib/subjects";
import { resolveLiveSubjectParam } from "@/lib/live-subjects";

interface LoadedFonts {
  regular: ArrayBuffer;
  medium: ArrayBuffer;
  semiBold: ArrayBuffer;
}

let fontCache: Promise<LoadedFonts> | null = null;

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength
  ) as ArrayBuffer;
}

function loadGeistFonts(): Promise<LoadedFonts> {
  if (!fontCache) {
    const fontsDir = path.join(process.cwd(), "src", "app", "api", "og", "fonts");
    fontCache = Promise.all([
      readFile(path.join(fontsDir, "Geist-Regular.ttf")),
      readFile(path.join(fontsDir, "Geist-Medium.ttf")),
      readFile(path.join(fontsDir, "Geist-SemiBold.ttf")),
    ]).then(([regular, medium, semiBold]) => ({
      regular: toArrayBuffer(regular),
      medium: toArrayBuffer(medium),
      semiBold: toArrayBuffer(semiBold),
    }));
  }
  return fontCache;
}

function piePath(share: number): string {
  const clamped = Math.max(0.06, Math.min(0.999, share));
  const angle = clamped * 2 * Math.PI;
  const x = Math.round((7 + 3.5 * Math.sin(angle)) * 100) / 100;
  const y = Math.round((7 - 3.5 * Math.cos(angle)) * 100) / 100;
  return `M7 7V3.5A3.5 3.5 0 ${clamped > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

async function loadAvatarDataUri(avatarPath: string | null): Promise<string | null> {
  if (!avatarPath) return null;
  try {
    const cleanRel = avatarPath.replace(/^\/+/, "");
    const absPath = path.join(process.cwd(), "public", cleanRel);
    const bytes = await readFile(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const mime = ext === ".png" ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

function SegmentedBar({
  score,
  toneHex,
  segWidth,
  segHeight,
  gap,
}: {
  score: number;
  toneHex: string;
  segWidth: number;
  segHeight: number;
  gap: number;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const filledCount = Math.round(clamped / 10);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: `${gap}px` }}>
      {Array.from({ length: 10 }, (_, idx) => (
        <div
          key={idx}
          style={{
            width: `${segWidth}px`,
            height: `${segHeight}px`,
            borderRadius: "9999px",
            backgroundColor:
              idx < filledCount ? toneHex : "rgba(255,255,255,0.11)",
          }}
        />
      ))}
    </div>
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  // People added by contributors exist only in the contribution store.
  const resolved = resolveSubjectParam(slug) ?? (await resolveLiveSubjectParam(slug).catch(() => null));

  if (!resolved) {
    return new Response("Not found", { status: 404 });
  }

  const { subject } = resolved;
  const [fonts, avatarUri] = await Promise.all([
    loadGeistFonts(),
    loadAvatarDataUri(subject.avatar),
  ]);

  const toneHex = TONE_HEX[getScoreTone(subject.score)];
  const subScores = getOrderedSubScores(subject.sub_scores);
  const isFourSubs = subScores.length >= 4;
  const featuredClaim = pickFeaturedClaim(subject);

  const rawProp = featuredClaim
    ? featuredClaim.proposition?.trim() || featuredClaim.quote
    : "";
  const claimText =
    rawProp.length > 142 ? `${rawProp.slice(0, 139).trimEnd()}...` : rawProp;

  const claimToneHex = featuredClaim
    ? TONE_HEX[getOutcomeTone(featuredClaim.outcome)]
    : "#A1A1AF";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0A0A0C",
          backgroundImage:
            "radial-gradient(ellipse 80% 50% at 50% -10%, rgba(255,255,255,0.045), transparent 70%)",
          padding: "48px 56px",
          color: "#F4F4F6",
          fontFamily: "Geist",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <svg width="20" height="20" viewBox="0 0 14 14">
              <circle
                cx="7"
                cy="7"
                r="5.5"
                fill="none"
                stroke="#F4F4F6"
                strokeWidth="1.5"
              />
              <path d={piePath(0.75)} fill="#F4F4F6" />
            </svg>
            <span
              style={{
                fontSize: "20px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#F4F4F6",
              }}
            >
              opencred
            </span>
          </div>

          <span style={{ fontSize: "17px", fontWeight: 400, color: "#858594" }}>
            {subject.x_handle ? `@${subject.x_handle}` : subject.group}
          </span>
        </div>

        {/* Hero identity + score poster row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "40px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "24px", flex: 1 }}>
            {avatarUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUri}
                alt={subject.name}
                width="88"
                height="88"
                style={{
                  width: "88px",
                  height: "88px",
                  borderRadius: "9999px",
                  objectFit: "cover",
                  border: "1px solid rgba(255,255,255,0.14)",
                }}
              />
            ) : (
              <div
                style={{
                  width: "88px",
                  height: "88px",
                  borderRadius: "9999px",
                  backgroundColor: "#141419",
                  border: "1px solid rgba(255,255,255,0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "28px",
                  fontWeight: 600,
                  color: "#A1A1AF",
                }}
              >
                {getInitials(subject.name)}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <span
                style={{
                  fontSize: "48px",
                  fontWeight: 600,
                  letterSpacing: "-0.03em",
                  lineHeight: 1.08,
                  color: "#F4F4F6",
                }}
              >
                {subject.name}
              </span>
              <span
                style={{
                  fontSize: "21px",
                  fontWeight: 400,
                  color: "#A1A1AF",
                }}
              >
                {subject.role}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: "12px",
            }}
          >
            <span
              style={{
                fontSize: "74px",
                fontWeight: 500,
                letterSpacing: "-0.035em",
                lineHeight: 0.95,
                color: toneHex,
              }}
            >
              {formatScore(subject.score)}
            </span>

            <SegmentedBar
              score={subject.score}
              toneHex={toneHex}
              segWidth={7}
              segHeight={22}
              gap={5}
            />

            <span style={{ fontSize: "16px", fontWeight: 400, color: "#858594" }}>
              {subject.n_resolved} resolved claims
            </span>
          </div>
        </div>

        {/* Sub-score segmented strip */}
        {subScores.length > 0 && (
          <div
            style={{
              display: "flex",
              paddingTop: "24px",
              borderTop: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            {subScores.map((item, idx) => {
              const subHex = TONE_HEX[getScoreTone(item.data.score)];
              const colPad = isFourSubs ? "22px" : "36px";
              return (
                <div
                  key={item.key}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    paddingLeft: idx > 0 ? colPad : "0px",
                    paddingRight: idx < subScores.length - 1 ? colPad : "0px",
                    borderLeft:
                      idx > 0 ? "1px solid rgba(255,255,255,0.08)" : "none",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                    }}
                  >
                    <span
                      style={{
                        fontSize: isFourSubs ? "16px" : "17px",
                        fontWeight: 500,
                        color: "#A1A1AF",
                      }}
                    >
                      {item.label}
                    </span>
                    <span
                      style={{
                        fontSize: isFourSubs ? "14px" : "15px",
                        fontWeight: 400,
                        color: "#858594",
                      }}
                    >
                      {item.data.n_resolved}{" "}
                      {item.data.n_resolved === 1 ? "claim" : "claims"}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: isFourSubs ? "24px" : "26px",
                        fontWeight: 500,
                        letterSpacing: "-0.02em",
                        lineHeight: 1,
                        color: subHex,
                      }}
                    >
                      {formatScore(item.data.score)}
                    </span>
                    <SegmentedBar
                      score={item.data.score}
                      toneHex={subHex}
                      segWidth={isFourSubs ? 5 : 6}
                      segHeight={isFourSubs ? 16 : 18}
                      gap={isFourSubs ? 3 : 4}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Featured self-contained claim proposition + verdict */}
        {featuredClaim && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              paddingTop: "22px",
              borderTop: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <span
              style={{
                fontSize: "21px",
                fontWeight: 400,
                lineHeight: 1.4,
                letterSpacing: "-0.01em",
                color: "#F4F4F6",
              }}
            >
              {claimText}
            </span>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                fontSize: "15px",
              }}
            >
              <svg width="15" height="15" viewBox="0 0 14 14">
                <circle
                  cx="7"
                  cy="7"
                  r="5.5"
                  fill="none"
                  stroke={claimToneHex}
                  strokeWidth="1.5"
                />
                {featuredClaim.outcome === "true" ? (
                  <circle cx="7" cy="7" r="3.5" fill={claimToneHex} />
                ) : featuredClaim.outcome === "false" ? (
                  <path
                    d="M5.2 5.2l3.6 3.6M8.8 5.2l-3.6 3.6"
                    fill="none"
                    stroke={claimToneHex}
                    strokeWidth="1.35"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d={piePath(
                      featuredClaim.outcome === "mostly_true"
                        ? 0.75
                        : featuredClaim.outcome === "mixed"
                          ? 0.5
                          : 0.25
                    )}
                    fill={claimToneHex}
                  />
                )}
              </svg>
              <span style={{ color: claimToneHex, fontWeight: 500 }}>
                {formatOutcomeLabel(featuredClaim.outcome)}
              </span>
              <span style={{ color: "#858594" }}>·</span>
              <span style={{ color: "#A1A1AF" }}>
                {formatClaimType(featuredClaim.type)}
              </span>
              {featuredClaim.said_on ? (
                <span style={{ color: "#858594" }}>·</span>
              ) : null}
              {featuredClaim.said_on ? (
                <span style={{ color: "#858594" }}>
                  {formatYear(featuredClaim.said_on)}
                </span>
              ) : null}
            </div>
          </div>
        )}

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "18px",
            borderTop: "1px solid rgba(255,255,255,0.08)",
            fontSize: "15px",
          }}
        >
          <span style={{ color: "#A1A1AF", fontWeight: 500 }}>
            opencred.ai/{subject.slug}
          </span>
          <span style={{ color: "#858594", fontWeight: 400 }}>
            Verified by open agents · CC BY 4.0
          </span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        {
          name: "Geist",
          data: fonts.regular,
          weight: 400,
          style: "normal",
        },
        {
          name: "Geist",
          data: fonts.medium,
          weight: 500,
          style: "normal",
        },
        {
          name: "Geist",
          data: fonts.semiBold,
          weight: 600,
          style: "normal",
        },
      ],
      headers: {
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}
