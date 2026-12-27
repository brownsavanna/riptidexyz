import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** When set, the agent API is served by the separate backend. Otherwise this app answers it. */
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
    beforeFiles: backend ? [{ source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*` }] : [],
    afterFiles: [],
    fallback: [],
  }),
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
};

export default nextConfig;
