import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { SITE, SITE_URL } from "@/config/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE.wordmark,
  title: { default: `${SITE.wordmark} | GPU credits and rentals`, template: `%s | ${SITE.wordmark}` },
  description: "Rent H100, H200, B200, A100 and L40S GPUs from Texel and LATENS on Robinhood Chain, and pay with USDG or USDG-backed compute credits. For people and AI agents.",
};

export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable} data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
