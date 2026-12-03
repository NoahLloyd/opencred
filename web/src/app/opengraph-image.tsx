import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt = "opencred: public track records, verified by open agents";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontsDir = path.join(process.cwd(), "src", "app", "api", "og", "fonts");

export default async function OpengraphImage() {
  const [regular, medium] = await Promise.all([
    readFile(path.join(fontsDir, "Geist-Regular.ttf")),
    readFile(path.join(fontsDir, "Geist-Medium.ttf")),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#08090A",
          backgroundImage:
            "radial-gradient(70% 420px at 50% 0%, rgba(255,255,255,0.06), transparent 72%)",
          color: "#F7F8F8",
          fontFamily: "Geist",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <svg width="44" height="44" viewBox="0 0 14 14">
            <circle cx="7" cy="7" r="5.5" fill="none" stroke="#F7F8F8" strokeWidth="1.5" />
            <path d="M7 7V3.5A3.5 3.5 0 1 1 3.5 7Z" fill="#F7F8F8" />
          </svg>
          <span style={{ fontSize: "40px", fontWeight: 500, letterSpacing: "-0.02em" }}>
            opencred
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
          <span
            style={{
              fontSize: "76px",
              fontWeight: 500,
              lineHeight: 1.05,
              letterSpacing: "-0.035em",
              maxWidth: "900px",
            }}
          >
            See how often public claims actually hold up.
          </span>
          <span style={{ fontSize: "28px", color: "#9BA1A6", maxWidth: "860px" }}>
            Track records built from verbatim quotes, primary sources, and multi-model verdicts.
          </span>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            paddingTop: "22px",
            borderTop: "1px solid rgba(255,255,255,0.08)",
            fontSize: "20px",
            color: "#858594",
          }}
        >
          <span style={{ color: "#A1A1AF", fontWeight: 500 }}>opencred.ai</span>
          <span>Open source · CC BY 4.0 data</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: medium, weight: 500, style: "normal" },
      ],
    }
  );
}
