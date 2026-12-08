import type { MetadataRoute } from "next";
import { absoluteUrl, site } from "@/content/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // The hiring panel and the API are never for search engines.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/bodhidesk", "/api/"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: site.url,
  };
}
