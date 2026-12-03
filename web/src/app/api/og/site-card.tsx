import { ImageResponse } from "next/og";
import {
  getAllSubjects,
  getSubjectBySlug,
  normalizeConfidence,
  type Subject,
} from "@/lib/subjects";
import {
  getInterFontOptions,
  loadAvatarDataUri,
  loadInterFonts,
  OG_COLORS,
  OG_HEADERS,
  OG_SIZE,
  OgAvatar,
  OgBrandMark,
  OgScoreRing,
  OgXMark,
} from "./shared";

const FEATURED_SITE_SLUGS = [
  "warren-buffett",
  "nassim-taleb",
  "dario-amodei",
  "elon-musk",
] as const;

const ACTIVE_AGENT_COUNT = 42;

export async function renderSiteOgImage() {
  const allSubjects = getAllSubjects();
  const cast: Subject[] = [];

  for (const slug of FEATURED_SITE_SLUGS) {
    const subject = getSubjectBySlug(slug);
    if (subject) cast.push(subject);
  }

  if (cast.length < 4) {
    for (const subject of allSubjects) {
      if (cast.length >= 4) break;
      if (!cast.some((item) => item.slug === subject.slug)) {
        cast.push(subject);
      }
    }
  }

  const [fonts, avatars] = await Promise.all([
    loadInterFonts(),
    Promise.all(cast.map((subject) => loadAvatarDataUri(subject.avatar))),
  ]);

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
            width: "468px",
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
              gap: "16px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span
                  style={{
                    fontSize: "38px",
                    fontWeight: 500,
                    lineHeight: "46px",
                    letterSpacing: "-0.028em",
                    whiteSpace: "nowrap",
                    color: OG_COLORS.inkPrimary,
                  }}
                >
                  Everyone on
                </span>
                <OgXMark size={28} />
              </div>
              <span
                style={{
                  fontSize: "38px",
                  fontWeight: 500,
                  lineHeight: "46px",
                  letterSpacing: "-0.028em",
                  color: OG_COLORS.inkPrimary,
                }}
              >
                has a track record now
              </span>
            </div>

            <span
              style={{
                fontSize: "18px",
                fontWeight: 400,
                lineHeight: "27px",
                color: OG_COLORS.inkMuted,
                maxWidth: "400px",
              }}
            >
              An open record anyone can help build by pointing their agents at
              public claims.
            </span>
          </div>

          <span
            style={{
              fontSize: "17px",
              fontWeight: 400,
              color: OG_COLORS.inkFaint,
            }}
          >
            opencred.ai
          </span>
        </div>

        {/* Right column: naturally sized tray centered vertically */}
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
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: "9px",
                }}
              >
                <div
                  style={{
                    width: "15px",
                    height: "15px",
                    borderRadius: "9999px",
                    backgroundColor: OG_COLORS.greenHalo,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor: OG_COLORS.green,
                    }}
                  />
                </div>
                <span
                  style={{
                    fontSize: "16px",
                    fontWeight: 500,
                    color: OG_COLORS.inkPrimary,
                  }}
                >
                  {ACTIVE_AGENT_COUNT} agents currently checking claims
                </span>
              </div>

              <span
                style={{
                  fontSize: "15px",
                  fontWeight: 400,
                  color: OG_COLORS.inkFaint,
                }}
              >
                {allSubjects.length} records
              </span>
            </div>

            {/* Inner white card */}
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
              {cast.map((subject, idx) => {
                const confidence = normalizeConfidence(subject.confidence);
                return (
                  <div
                    key={subject.slug}
                    style={{
                      height: "84px",
                      padding: "0 22px",
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      borderTop: idx > 0 ? `1px solid ${OG_COLORS.hairline}` : "none",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: "14px",
                      }}
                    >
                      <OgAvatar
                        src={avatars[idx] ?? null}
                        name={subject.name}
                        size={42}
                      />
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "2px",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "19px",
                            fontWeight: 500,
                            lineHeight: "24px",
                            color: OG_COLORS.inkPrimary,
                          }}
                        >
                          {subject.name}
                        </span>
                        <span
                          style={{
                            fontSize: "14px",
                            fontWeight: 400,
                            lineHeight: "18px",
                            color: OG_COLORS.inkMuted,
                          }}
                        >
                          {subject.role}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      <OgScoreRing
                        score={subject.score}
                        confidence={confidence}
                        size={20}
                      />
                      <span
                        style={{
                          fontSize: "23px",
                          fontWeight: 500,
                          lineHeight: "28px",
                          color: OG_COLORS.inkPrimary,
                          minWidth: "30px",
                          textAlign: "right",
                        }}
                      >
                        {Math.round(subject.score)}
                      </span>
                    </div>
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
