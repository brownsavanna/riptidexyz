import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { SITE, SITE_URL } from "@/config/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE.wordmark,
  title: { default: `${SITE.wordmark} | GPU credits and rentals`, template: `%s | ${SITE.wordmark}` },
  description: "A prototype that lets humans and AI agents rent GPUs in one click using dollar-backed compute credits. All prices, operators and balances are sample data.",
};

export const viewport: Viewport = { themeColor: "#053B44" };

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
