import { createElement } from "react";
import type { Metadata } from "next";
import { company } from "@/content/company";
import type { Faq } from "@/content/faqs";
import { PRICES_CONFIRMED, plans } from "@/content/pricing";
import { absoluteUrl, site } from "@/content/site";

/* --------------------------------------------------------------------------
   Page metadata
   -------------------------------------------------------------------------- */

export type PageMetaInput = {
  /** Page name only, e.g. "Pricing". Becomes "Pricing | Bodhinox Connect". */
  title: string;
  /** 140 to 160 characters, unique per page. */
  description: string;
  /** Route path, e.g. "/pricing". Becomes the canonical URL. */
  path: string;
  /** Use `title` as the full title without the brand suffix (home page). */
  absoluteTitle?: boolean;
  /** "article" for guides. */
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  noIndex?: boolean;
};

const SUFFIX = ` | ${site.name}`;

/**
 * Metadata for one page: title, description, canonical, Open Graph and Twitter.
 * The OG image comes from the opengraph-image.tsx file in the route folder,
 * which Next.js adds on top of this object.
 */
export function pageMetadata(input: PageMetaInput): Metadata {
  const fullTitle = input.absoluteTitle ? input.title : `${input.title}${SUFFIX}`;
  const url = absoluteUrl(input.path);

  if (process.env.NODE_ENV !== "production") {
    if (fullTitle.length > 60) console.warn(`[seo] title over 60 chars (${fullTitle.length}): ${fullTitle}`);
    const n = input.description.length;
    if (n < 140 || n > 160) console.warn(`[seo] description should be 140-160 chars (${n}): ${input.path}`);
  }

  return {
    title: { absolute: fullTitle },
    description: input.description,
    alternates: { canonical: url, languages: { "en-IN": url, "x-default": url } },
    openGraph: {
      type: input.type ?? "website",
      url,
      title: fullTitle,
      description: input.description,
      siteName: site.name,
      locale: site.locale,
      ...(input.type === "article"
        ? { publishedTime: input.publishedTime, modifiedTime: input.modifiedTime ?? input.publishedTime }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: input.description,
    },
    ...(input.noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** Absolute URL of a route's opengraph-image.tsx output (the sitemap and Article JSON-LD use it). */
export function ogImageUrl(path: string): string {
  return absoluteUrl(path === "/" ? "/opengraph-image" : `${path}/opengraph-image`);
}

/** Site-wide robots default: index everything and allow large previews. */
export const defaultRobots: Metadata["robots"] = {
  index: true,
  follow: true,
  "max-image-preview": "large",
  "max-snippet": -1,
  "max-video-preview": -1,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
};

/* --------------------------------------------------------------------------
   JSON-LD
   -------------------------------------------------------------------------- */

type JsonLdData = Record<string, unknown> | Record<string, unknown>[];

/**
 * Renders one <script type="application/ld+json">. Server component.
 * Usage: <JsonLd data={faqPageJsonLd(homeFaqs)} />
 */
export function JsonLd({ data }: { data: JsonLdData }) {
  // Escape "<" so a string in the data can never close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return createElement("script", { type: "application/ld+json", dangerouslySetInnerHTML: { __html: json } });
}

const ORG_ID = `${site.url}/#organization`;
const SITE_ID = `${site.url}/#website`;

export function organizationJsonLd() {
  const address = company.address;
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: site.name,
    url: site.url,
    logo: absoluteUrl("/logo.png"),
    email: site.email,
    description: site.description,
    legalName: company.legalName || company.operator,
    ...(company.phone ? { telephone: company.phone } : {}),
    ...(company.udyam
      ? { identifier: { "@type": "PropertyValue", propertyID: "Udyam registration", value: company.udyam } }
      : {}),
    ...(address
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: address.street,
            addressLocality: address.locality,
            addressRegion: address.region,
            postalCode: address.postalCode,
            addressCountry: address.country,
          },
        }
      : {}),
    areaServed: company.countryCode,
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: site.email,
        ...(company.phone ? { telephone: company.phone } : {}),
        areaServed: company.countryCode,
        // Add "hi" here only once Hindi support is actually offered.
        availableLanguage: ["en"],
      },
    ],
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE_ID,
    name: site.name,
    url: site.url,
    inLanguage: site.language,
    publisher: { "@id": ORG_ID },
  };
}

/**
 * SoftwareApplication, with one INR offer per priced plan once PRICES_CONFIRMED.
 * Use on Home and Pricing. Never add aggregateRating or review without real reviews.
 */
export function softwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: site.name,
    url: site.url,
    description: site.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    publisher: { "@id": ORG_ID },
    ...(PRICES_CONFIRMED ? { offers: offersFromPlans() } : {}),
  };
}

function offersFromPlans() {
  return plans
    .filter((p) => p.price.monthly !== null)
    .map((p) => ({
      "@type": "Offer",
      name: `${p.name} plan`,
      price: String(p.price.monthly),
      priceCurrency: "INR",
      url: absoluteUrl("/pricing"),
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: String(p.price.monthly),
        priceCurrency: "INR",
        unitCode: "MON",
        unitText: "MONTH",
        valueAddedTaxIncluded: false,
      },
    }));
}

/** FAQPage from the same array the page renders. */
export function faqPageJsonLd(faqs: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export type Crumb = { name: string; path: string };

/** BreadcrumbList. Home is added first automatically. */
export function breadcrumbJsonLd(crumbs: Crumb[]) {
  const all: Crumb[] = [{ name: "Home", path: "/" }, ...crumbs];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.path),
    })),
  };
}

export type ArticleInput = {
  title: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified?: string;
};

export function articleJsonLd(a: ArticleInput) {
  const url = absoluteUrl(a.path);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.description,
    url,
    mainEntityOfPage: url,
    image: ogImageUrl(a.path),
    datePublished: a.datePublished,
    dateModified: a.dateModified ?? a.datePublished,
    inLanguage: site.language,
    author: { "@type": "Organization", "@id": ORG_ID, name: site.name, url: site.url },
    publisher: {
      "@type": "Organization",
      "@id": ORG_ID,
      name: site.name,
      url: site.url,
      logo: { "@type": "ImageObject", url: absoluteUrl("/logo.png") },
    },
  };
}




/* --------------------------------------------------------------------------
   JobPosting (Google for Jobs). Only for jobs that are taking applications.
   -------------------------------------------------------------------------- */

export type JobPostingInput = {
  title: string;
  slug: string;
  job_code: string;
  /** HTML description, already escaped (lib/careers/richtext.ts). */
  descriptionHtml: string;
  posted_at: Date;
  application_deadline: string | null;
  employment_type: "full_time" | "part_time" | "contract" | "internship";
  work_mode: "onsite" | "hybrid" | "remote";
  locations: { city: string; region: string; country: string }[];
  remoteCountryNames: string[];
  internship_paid: boolean | null;
  comp_min: number | null;
  comp_max: number | null;
  comp_currency: string;
  comp_period: "hour" | "month" | "year" | null;
  comp_visible: boolean;
  experience_min_years: number;
  education_level: string | null;
  openings: number;
};

const EMPLOYMENT_TYPE = { full_time: "FULL_TIME", part_time: "PART_TIME", contract: "CONTRACTOR", internship: "INTERN" } as const;
const CREDENTIAL = {
  high_school: "high school",
  diploma: "associate degree",
  bachelors: "bachelor degree",
  masters: "postgraduate degree",
  certificate: "professional certificate",
} as const;

/** ISO date-time in IST (+05:30). */
function istIso(d: Date): string {
  const shifted = new Date(d.getTime() + 330 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}+05:30`;
}

export function jobPostingJsonLd(j: JobPostingInput) {
  const url = absoluteUrl(`/careers/${j.slug}`);
  const unpaid = j.employment_type === "internship" && j.internship_paid === false;
  const showPay = j.comp_visible && !unpaid && (j.comp_min !== null || j.comp_max !== null) && j.comp_period;
  const unit = { hour: "HOUR", month: "MONTH", year: "YEAR" } as const;

  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: j.title,
    description: j.descriptionHtml,
    identifier: { "@type": "PropertyValue", name: site.name, value: j.job_code },
    datePosted: istIso(new Date(j.posted_at)),
    ...(j.application_deadline ? { validThrough: `${j.application_deadline}T23:59:59+05:30` } : {}),
    employmentType: EMPLOYMENT_TYPE[j.employment_type],
    hiringOrganization: {
      "@type": "Organization",
      "@id": ORG_ID,
      name: site.name,
      sameAs: site.url,
      logo: absoluteUrl("/logo.png"),
    },
    ...(j.work_mode === "remote"
      ? {
          jobLocationType: "TELECOMMUTE",
          applicantLocationRequirements: j.remoteCountryNames.map((name) => ({ "@type": "Country", name })),
        }
      : {
          jobLocation: j.locations.map((l) => ({
            "@type": "Place",
            address: { "@type": "PostalAddress", addressLocality: l.city, addressRegion: l.region, addressCountry: l.country },
          })),
        }),
    ...(showPay
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: j.comp_currency,
            value: {
              "@type": "QuantitativeValue",
              ...(j.comp_min !== null && j.comp_max !== null && j.comp_max !== j.comp_min
                ? { minValue: j.comp_min, maxValue: j.comp_max }
                : { value: j.comp_min ?? j.comp_max }),
              unitText: unit[j.comp_period as "hour" | "month" | "year"],
            },
          },
        }
      : {}),
    ...(j.experience_min_years > 0
      ? {
          experienceRequirements: {
            "@type": "OccupationalExperienceRequirements",
            monthsOfExperience: Math.round(j.experience_min_years * 12),
          },
        }
      : {}),
    ...(j.education_level && j.education_level in CREDENTIAL
      ? {
          educationRequirements: {
            "@type": "EducationalOccupationalCredential",
            credentialCategory: CREDENTIAL[j.education_level as keyof typeof CREDENTIAL],
          },
        }
      : {}),
    totalJobOpenings: j.openings,
    directApply: true,
    url,
  };
}
