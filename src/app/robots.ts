import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** The private pages are not listed here: search engines must be able to ask for them to read that they stay out (next.config.ts). */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE}/sitemap.xml` };
}
