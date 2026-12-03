import { ImageResponse } from "next/og";
import {
  formatShortDate,
  formatSourceDomain,
  getAllSubjects,
  type Claim,
  type Subject,
} from "@/lib/subjects";
import {
  getInterFontOptions,
  getOgOutcomeMeta,
  loadAvatarDataUri,
  loadInterFonts,
  OG_COLORS,
  OG_HEADERS,
  OG_SIZE,
  OgAvatar,
  OgBrandMark,
} from "../../shared";

function findClaimById(id: string): { subject: Subject; claim: Claim } | null {
  const target = decodeURIComponent(id).trim();
  if (!target) return null;
  for (const subject of getAllSubjects()) {
    const claim = subject.claims.find((c) => c.id === target);
    if (claim) {
      return { subject, claim };
    }
  }
  return null;
}

function formatMonthYear(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const ym = dateStr.match(/^(\d{4})-(\d{2})/);
  if (ym) {
    const month = months[Number(ym[2]) - 1];
    return month ? `${month} ${ym[1]}` : dateStr;
  }
  return dateStr;
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen - 3);
  const lastSpace = slice.lastIndexOf(" ");
  const boundary = lastSpace > Math.floor(maxLen * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${boundary.replace(/[,;:\s]+$/, "")}...`;
}

function summarizeEvidence(claim: Claim): string {
  const first = claim.evidence[0];
  if (first?.title) {
    return truncateText(first.title, 56);
  }
  const domain = formatSourceDomain(first?.url || claim.source_url);
  if (domain) return domain;
  return truncateText(claim.source_title || "Public record", 56);
}

function summarizeChecks(claim: Claim): string {
  if (claim.checked?.text) {
    return truncateText(claim.checked.text, 42);
  }
  const n = claim.evidence.length;
  if (n > 0) {
    return `${n} ${n === 1 ? "source" : "sources"} cited`;
  }
  return claim.quote_verified ? "Verified quote" : "Public record";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const found = findClaimById(id);

  if (!found) {
    return new Response("Not found", { status: 404 });
  }

  const { subject, claim } = found;
  const [fonts, avatarUri] = await Promise.all([
    loadInterFonts(),
    loadAvatarDataUri(subject.avatar),
  ]);

  const outcome = getOgOutcomeMeta(claim.outcome);
  const rawQuote = (claim.quote || claim.proposition).trim();
  const displayQuote = truncateText(rawQuote, 175);
  const saidDate = formatShortDate(claim.said_on);

  const evidenceLabel = summarizeEvidence(claim);
  const outcomeDate = formatMonthYear(claim.evidence[0]?.published);
  const checksLabel = summarizeChecks(claim);

  const rows: { label: string; value: string }[] = [
    { label: "Evidence", value: evidenceLabel },
  ];
  if (outcomeDate) {
    rows.push({ label: "Outcome date", value: outcomeDate });
  }
  rows.push({ label: "Checks", value: checksLabel });

  const quoteFontSize = displayQuote.length > 125 ? "28px" : "32px";
  const quoteLineHeight = displayQuote.length > 125 ? "40px" : "44px";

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
            flex: 1,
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
              gap: "22px",
            }}
          >
            {/* Speaker */}
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: "14px",
              }}
            >
              <OgAvatar src={avatarUri} name={subject.name} size={44} />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                <span
                  style={{
                    fontSize: "20px",
                    fontWeight: 500,
                    lineHeight: "24px",
                    color: OG_COLORS.inkPrimary,
                  }}
                >
                  {subject.name}
                </span>
                <span
                  style={{
                    fontSize: "15px",
                    fontWeight: 400,
                    lineHeight: "20px",
                    color: OG_COLORS.inkMuted,
                  }}
                >
                  {subject.role}
                </span>
              </div>
            </div>

            {/* Quote */}
            <span
              style={{
                fontSize: quoteFontSize,
                fontWeight: 400,
                lineHeight: quoteLineHeight,
                letterSpacing: "-0.02em",
                color: OG_COLORS.inkPrimary,
                maxWidth: "560px",
              }}
            >
              {`\u201C${displayQuote}\u201D`}
            </span>

            {saidDate ? (
              <span
                style={{
                  fontSize: "16px",
                  fontWeight: 400,
                  color: OG_COLORS.inkFaint,
                }}
              >
                {saidDate}
              </span>
            ) : null}
          </div>

          <span
            style={{
              fontSize: "16px",
              fontWeight: 400,
              color: OG_COLORS.inkFaint,
            }}
          >
            opencred.ai/{subject.slug}
          </span>
        </div>

        {/* Right column: naturally sized verdict tray centered vertically */}
        <div
          style={{
            width: "390px",
            flexShrink: 0,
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
            {/* Verdict header */}
            <div
              style={{
                height: "46px",
                padding: "0 16px",
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: "9px",
              }}
            >
              <div
                style={{
                  width: "9px",
                  height: "9px",
                  borderRadius: "9999px",
                  backgroundColor: outcome.color,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: "17px",
                  fontWeight: 500,
                  color: OG_COLORS.inkPrimary,
                }}
              >
                {outcome.label}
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
              {rows.map((row, idx) => (
                <div
                  key={row.label}
                  style={{
                    minHeight: "74px",
                    padding: "14px 20px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: "3px",
                    borderTop: idx > 0 ? `1px solid ${OG_COLORS.hairline}` : "none",
                  }}
                >
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 400,
                      lineHeight: "17px",
                      color: OG_COLORS.inkFaint,
                    }}
                  >
                    {row.label}
                  </span>
                  <span
                    style={{
                      fontSize: "16px",
                      fontWeight: 500,
                      lineHeight: "22px",
                      color: OG_COLORS.inkPrimary,
                    }}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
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
