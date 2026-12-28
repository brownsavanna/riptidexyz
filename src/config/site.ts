/** The product name and domain. Every page and message reads them from here. */
export const SITE = {
  /** For the logo and headings. */
  wordmark: "RIPTYDE",
  /** For sentences. */
  name: "Riptyde",
  /** For addresses, package names and saved browser data. */
  slug: "riptyde",
  /** The domain without "www". Vercel sends visitors from here to the www address below. */
  domain: "riptyde.xyz",
} as const;

/** The main address of the website. */
export const SITE_URL = `https://www.${SITE.domain}`;
