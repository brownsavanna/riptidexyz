import path from "node:path";
import type { NextConfig } from "next";

const WALLETCONNECT = ["walletconnect.com", "walletconnect.org"];
const rpc = process.env.NEXT_PUBLIC_RPC_URL?.trim() || "https://rpc.mainnet.chain.robinhood.com";

/**
 * The only places a page may load from or send to. If someone slipped a bad script into a page, this stops it loading
 * more code or sending data elsewhere. Next.js and the theme script need inline scripts, so those stay allowed.
 */
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  ["connect-src 'self'", new URL(rpc).origin, ...WALLETCONNECT.flatMap((host) => [`https://*.${host}`, `wss://*.${host}`]), ...(process.env.NODE_ENV === "development" ? ["ws:"] : [])].join(" "),
  ["frame-src", ...WALLETCONNECT.map((host) => `https://*.${host}`)].join(" "),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: policy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** When set, every /api address is served by the separate backend. Otherwise this app answers it. */
function backendOrigin(): string | null {
  const value = process.env.BACKEND_URL?.trim();
  if (!value) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  const local = url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
  if (!url || !(url.protocol === "https:" || (local && url.protocol === "http:"))) {
    throw new Error("BACKEND_URL must be a full address that starts with https://, such as https://your-app.up.railway.app");
  }
  return url.origin;
}

const backend = backendOrigin();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: path.resolve(".") },
  rewrites: async () => ({
    beforeFiles: backend ? [{ source: "/api/:path*", destination: `${backend}/api/:path*` }] : [],
    afterFiles: [],
    fallback: [],
  }),
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
};

export default nextConfig;
