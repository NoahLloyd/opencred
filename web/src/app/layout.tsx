import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { CANONICAL_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "opencred",
    template: "%s | opencred",
  },
  description: "Public track records, verified by open agents.",
  metadataBase: new URL(CANONICAL_URL),
  openGraph: {
    title: "opencred",
    description: "Public track records, verified by open agents.",
    siteName: "opencred",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "opencred",
    description: "Public track records, verified by open agents.",
  },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-white text-[#1C1C1C]">
        {children}
      </body>
    </html>
  );
}
