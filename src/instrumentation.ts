import { backendWarning } from "@/lib/backendWarning";

/** Next.js runs this once when a website server starts. */
export function register() {
  const warning = backendWarning({ NODE_ENV: process.env.NODE_ENV, BACKEND_URL: process.env.BACKEND_URL });
  if (warning) console.warn(warning);
}
