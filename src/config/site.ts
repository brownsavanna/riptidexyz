/** The product name and domain. Every page and message reads them from here. */
export const SITE = {
  /** For the logo and headings. */
  wordmark: "RIPTYDE",
  /** For sentences. */
  name: "Riptyde",
  /** For addresses, package names and saved browser data. */
  slug: "riptyde",
  /** PLACEHOLDER. The .example ending can never be a real website. Replace it once the domain is confirmed. */
  domain: "riptyde.example",
} as const;

export const SITE_URL = `https://${SITE.domain}`;
