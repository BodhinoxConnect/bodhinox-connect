import type { MetadataRoute } from "next";
import { routes } from "@/content/nav";
import { PAGE_DATES } from "@/content/seo";
import { absoluteUrl } from "@/content/site";
import { getSitemapJobs } from "@/lib/server/jobs";

/**
 * sitemap.xml: every indexable page with its real content date (PAGE_DATES)
 * and en-IN / x-default alternates, plus each job that is taking
 * applications. Refreshed hourly and whenever a job is published or closed.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = routes.map((r) => {
    const lastModified = PAGE_DATES[r.path];
    // Fails the build if a new route was added without a date.
    if (!lastModified) throw new Error(`[sitemap] add ${r.path} to PAGE_DATES in content/seo.ts`);
    const url = absoluteUrl(r.path);
    return {
      url,
      lastModified,
      changeFrequency: r.changeFrequency,
      priority: r.priority,
      alternates: { languages: { "en-IN": url, "x-default": url } },
    };
  });

  let jobs: Awaited<ReturnType<typeof getSitemapJobs>> = [];
  try {
    jobs = await getSitemapJobs();
  } catch (err) {
    console.error("[sitemap] jobs unavailable:", err instanceof Error ? err.message : err);
  }

  return [
    ...pages,
    ...jobs.map((j) => {
      const url = absoluteUrl(`/careers/${j.slug}`);
      return {
        url,
        lastModified: new Date(j.updated_at).toISOString().slice(0, 10),
        changeFrequency: "weekly" as const,
        priority: 0.6,
        alternates: { languages: { "en-IN": url, "x-default": url } },
      };
    }),
  ];
}
