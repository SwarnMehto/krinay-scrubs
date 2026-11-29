import type { Metadata } from "next";

import ScrubsLandingPage from "@/components/scrubs-landing/ScrubsLandingPage";
import { homeTestimonials } from "@/data/homepage";
import { getScrubProducts } from "@/data/products";
import { getScrubSetBasePrice } from "@/lib/scrub-pricing";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://krinay.in"
).replace(/\/$/, "");

const pageUrl = `${siteUrl}/scrubs`;
const pageTitle = "Premium Medical Scrubs for Long Shifts | Krinay Scrubs";
const pageDescription =
  "Shop Krinay medical scrubs for doctors, nurses and medical students. Explore styles, colours and sizes, with secure checkout and delivery across India.";

const scrubProducts = getScrubProducts();
const heroImage =
  scrubProducts.some(
    (product) => product.slug === "womens-athletic-scrub-set-royal-blue",
  )
    ? "/images/scrubs-landing/hero-royal-blue.webp"
    : scrubProducts.find((product) => product.inStock && product.isBestseller)
        ?.image ??
      scrubProducts[0]?.image ??
      "/images/home/hero-models.jpg";
const heroImageUrl = new URL(heroImage, siteUrl).toString();

export const metadata: Metadata = {
  title: {
    absolute: pageTitle,
  },
  description: pageDescription,
  alternates: {
    canonical: pageUrl,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "Krinay Scrubs",
    url: pageUrl,
    title: pageTitle,
    description: pageDescription,
    images: [
      {
        url: heroImageUrl,
        alt: "Krinay medical scrubs for healthcare professionals",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: [heroImageUrl],
  },
};

function safeJsonLd(value: object) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export default function ScrubsPage() {
  const productListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${pageUrl}#products`,
    name: "Krinay Medical Scrubs",
    itemListElement: scrubProducts.map((product, index) => {
      const productUrl = `${siteUrl}/product/${product.slug}`;
      const price = getScrubSetBasePrice(product);

      return {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          name: product.name,
          description: product.shortDescription,
          url: productUrl,
          image: new URL(product.image, siteUrl).toString(),
          brand: {
            "@type": "Brand",
            name: "Krinay",
          },
          ...(price > 0
            ? {
                offers: {
                  "@type": "Offer",
                  url: productUrl,
                  priceCurrency: "INR",
                  price,
                  availability: product.inStock
                    ? "https://schema.org/InStock"
                    : "https://schema.org/OutOfStock",
                  itemCondition: "https://schema.org/NewCondition",
                },
              }
            : {}),
        },
      };
    }),
  };

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "Krinay Scrubs",
        alternateName: "Krinay",
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: `${siteUrl}/images/logo.png`,
        },
        email: "contact@krinay.in",
        telephone: "+91 95994 43877",
        address: {
          "@type": "PostalAddress",
          streetAddress: "First Floor, Plot No. 63, Harsh Vihar, Pitampura",
          addressLocality: "Delhi",
          postalCode: "110034",
          addressCountry: "IN",
        },
        sameAs: ["https://www.instagram.com/krinayscrubs/"],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "Krinay Scrubs",
        publisher: {
          "@id": `${siteUrl}/#organization`,
        },
        inLanguage: "en-IN",
      },
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: pageTitle,
        description: pageDescription,
        isPartOf: {
          "@id": `${siteUrl}/#website`,
        },
        mainEntity: {
          "@id": `${pageUrl}#products`,
        },
        inLanguage: "en-IN",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: siteUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Scrubs",
            item: pageUrl,
          },
        ],
      },
      productListSchema,
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(structuredData),
        }}
      />
      <ScrubsLandingPage
        products={scrubProducts}
        testimonials={homeTestimonials}
      />
    </>
  );
}
