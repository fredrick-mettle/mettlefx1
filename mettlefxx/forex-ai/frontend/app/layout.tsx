import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mettlefx — Transparent FX Technical Analysis",
  description:
    "Live forex charts, technical indicators, and explainable prediction signals with confidence scores and outcome tracking. Educational technical analysis — not financial advice.",
};

export const viewport: Viewport = {
  themeColor: "#060a13",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060a13] text-slate-200 antialiased">
        {children}
      </body>
    </html>
  );
}
