import { ImageResponse } from "next/og";
import {
  formatConfidenceLabel,
  formatRange,
  normalizeConfidence,
  resolveSubjectParam,
  type SubScore,
  type SubScoreKey,
} from "@/lib/subjects";
import { resolveLiveSubjectParam } from "@/lib/live-subjects";
import {
  getInterFontOptions,
  getOgScoreColor,
  loadAvatarDataUri,
  loadInterFonts,
  OG_COLORS,
  OG_HEADERS,
  OG_SIZE,
  OgAvatar,
  OgBrandMark,
  OgScoreRing,
} from "../shared";

const PERSON_SUB_SCORE_ORDER: { key: SubScoreKey; label: string }[] = [
  { key: "factual", label: "Factual" },
  { key: "promise", label: "Promises" },
  { key: "prediction", label: "Predictions" },
  { key: "guidance", label: "Guidance" },
];

function getPersonSubScores(
  subScores: Partial<Record<SubScoreKey, SubScore>>
): { key: SubScoreKey; label: string; data: SubScore }[] {
  const rows: { key: SubScoreKey; label: string; data: SubScore }[] = [];
  for (const item of PERSON_SUB_SCORE_ORDER) {
    const data = subScores[item.key];
    if (data && data.n_resolved > 0) {
      rows.push({ key: item.key, label: item.label, data });
    }
  }
  return rows;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  // People added by contributors exist only in the contribution store.
  const resolved =
    resolveSubjectParam(slug) ??
    (await resolveLiveSubjectParam(slug).catch(() => null));

  if (!resolved) {
    return new Response("Not found", { status: 404 });
  }

  const { subject } = resolved;
  const [fonts, avatarUri] = await Promise.all([
    loadInterFonts(),
    loadAvatarDataUri(subject.avatar),
  ]);

  const confidence = normalizeConfidence(subject.confidence);
  const subScores = getPersonSubScores(subject.sub_scores);
  const roundedScore = Math.round(subject.score);

  return new ImageResponse(
    (
      <div
        style={{
          width: `${OG_SIZE.width}px`,
          height: `${OG_SIZE.height}px`,
          display: "flex",
          flexDirection: "row",
          alignItems: "stretch",
          gap: "48px",
          padding: "46px 52px",
          backgroundColor: OG_COLORS.bg,
          color: OG_COLORS.inkPrimary,
          fontFamily: "Inter",
        }}
      >
        {/* Left column */}
        <div
          style={{
            width: "452px",
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <OgBrandMark />

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "28px",
            }}
          >
            {/* Identity */}
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: "18px",
              }}
            >
              <OgAvatar src={avatarUri} name={subject.name} size={68} />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  flex: 1,
                }}
              >
                <span
                  style={{
                    fontSize: "36px",
                    fontWeight: 500,
                    lineHeight: "42px",
                    letterSpacing: "-0.025em",
                    color: OG_COLORS.inkPrimary,
                  }}
                >
                  {subject.name}
                </span>
                <span
                  style={{
                    fontSize: "19px",
                    fontWeight: 400,
                    lineHeight: "25px",
                    color: OG_COLORS.inkMuted,
                  }}
                >
                  {subject.role}
                </span>
              </div>
            </div>

            {/* Score lockup */}
            {subject.insufficient_record ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span
                  style={{
                    fontSize: "24px",
                    fontWeight: 500,
                    color: OG_COLORS.inkMuted,
                  }}
                >
                  Insufficient record
                </span>
                <span
                  style={{
                    fontSize: "16px",
                    fontWeight: 400,
                    color: OG_COLORS.inkFaint,
                  }}
                >
                  Fewer than 5 resolved claims
                </span>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: "16px",
                }}
              >
                <OgScoreRing
                  score={subject.score}
                  confidence={confidence}
                  size={42}
                />
                <span
                  style={{
                    fontSize: "56px",
                    fontWeight: 500,
                    lineHeight: "56px",
                    letterSpacing: "-0.03em",
                    color: OG_COLORS.inkPrimary,
                  }}
                >
                  {roundedScore}
                </span>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "17px",
                      fontWeight: 400,
                      lineHeight: "22px",
                      color: OG_COLORS.inkMuted,
                    }}
                  >
                    out of 100
                  </span>
                  <span
                    style={{
                      fontSize: "15px",
                      fontWeight: 400,
                      lineHeight: "20px",
                      color: OG_COLORS.inkFaint,
                    }}
                  >
                    80% range {formatRange(subject.interval_80)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <span
            style={{
              fontSize: "17px",
              fontWeight: 400,
              color: OG_COLORS.inkFaint,
            }}
          >
            opencred.ai/{subject.slug}
          </span>
        </div>

        {/* Right column: naturally sized breakdown tray centered vertically */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: OG_COLORS.tray,
              border: `1px solid ${OG_COLORS.trayBorder}`,
              borderRadius: "24px",
              padding: "8px",
            }}
          >
            {/* Tray header */}
            <div
              style={{
                height: "48px",
                padding: "0 18px",
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontSize: "16px",
                  fontWeight: 500,
                  color: OG_COLORS.inkPrimary,
                }}
              >
                {subject.n_resolved}{" "}
                {subject.n_resolved === 1 ? "resolved claim" : "resolved claims"}
              </span>
              <span
                style={{
                  fontSize: "15px",
                  fontWeight: 400,
                  color: OG_COLORS.inkMuted,
                }}
              >
                {formatConfidenceLabel(confidence)}
              </span>
            </div>

            {/* Inner white breakdown table */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: OG_COLORS.bg,
                border: `1px solid ${OG_COLORS.cardBorder}`,
                borderRadius: "18px",
                overflow: "hidden",
              }}
            >
              {subScores.map((item, idx) => {
                const subConf = normalizeConfidence(item.data.confidence);
                const barColor = getOgScoreColor(item.data.score, subConf);
                const clampedPct = Math.max(4, Math.min(100, Math.round(item.data.score)));
                return (
                  <div
                    key={item.key}
                    style={{
                      height: "78px",
                      padding: "0 22px",
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "18px",
                      borderTop: idx > 0 ? `1px solid ${OG_COLORS.hairline}` : "none",
                    }}
                  >
                    <div
                      style={{
                        width: "120px",
                        flexShrink: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "17px",
                          fontWeight: 500,
                          lineHeight: "22px",
                          color: OG_COLORS.inkPrimary,
                        }}
                      >
                        {item.label}
                      </span>
                      <span
                        style={{
                          fontSize: "13px",
                          fontWeight: 400,
                          lineHeight: "17px",
                          color: OG_COLORS.inkFaint,
                        }}
                      >
                        {item.data.n_resolved}{" "}
                        {item.data.n_resolved === 1 ? "claim" : "claims"}
                      </span>
                    </div>

                    <div
                      style={{
                        flex: 1,
                        height: "8px",
                        borderRadius: "9999px",
                        backgroundColor: OG_COLORS.hairline,
                        display: "flex",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${clampedPct}%`,
                          height: "8px",
                          borderRadius: "9999px",
                          backgroundColor: barColor,
                        }}
                      />
                    </div>

                    <span
                      style={{
                        width: "40px",
                        flexShrink: 0,
                        textAlign: "right",
                        fontSize: "22px",
                        fontWeight: 500,
                        lineHeight: "26px",
                        color: OG_COLORS.inkPrimary,
                      }}
                    >
                      {Math.round(item.data.score)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: getInterFontOptions(fonts),
      headers: OG_HEADERS,
    }
  );
}
