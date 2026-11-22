"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Menu,
  Search,
  ShoppingBag,
} from "lucide-react";
import { useState } from "react";

import styles from "./ScrubsLandingPage.module.css";

export type ScrubsHeroColourOption = {
  name: string;
  slug: string;
  productName: string;
  image: string;
  fallbackImage?: string;
};

type ScrubsHeroProps = {
  options: ScrubsHeroColourOption[];
  fallbackImage?: string;
};

const navigationLinks = [
  { label: "Home", href: "/" },
  { label: "Women", href: "/category/women" },
  { label: "Men", href: "/category/men" },
  { label: "Lab Coats", href: "/category/lab-coats" },
  { label: "Group Orders", href: "/bulk-order" },
  { label: "About", href: "/about" },
  { label: "FAQ", href: "#faqs" },
  { label: "Contact", href: "/contact" },
];

const colourSwatches: Record<string, string> = {
  "Royal Blue": "#2563eb",
  "Airforce Blue": "#5f7898",
  Black: "#171717",
  Wine: "#881337",
  "Mediterranean Olive": "#657153",
};

function LandingNavigation() {
  return (
    <header className={styles.navShell}>
      <nav className={styles.navBar} aria-label="Krinay scrubs">
        <Link href="/" className={styles.logoLink} aria-label="Krinay home">
          <Image
            src="/images/logo.png"
            alt="Krinay"
            width={52}
            height={52}
            priority
            className={styles.logo}
          />
        </Link>

        <div className={styles.desktopLinks}>
          {navigationLinks.map((item) => (
            <Link key={item.label} href={item.href} className={styles.navLink}>
              {item.label}
            </Link>
          ))}
        </div>

        <div className={styles.navActions}>
          <details className={styles.searchMenu}>
            <summary aria-label="Search products" title="Search products">
              <Search size={19} aria-hidden="true" />
            </summary>
            <form action="/shop" method="get" className={styles.searchPanel}>
              <label htmlFor="scrubs-nav-search">Search Krinay products</label>
              <div>
                <input
                  id="scrubs-nav-search"
                  name="search"
                  type="search"
                  placeholder="Search scrubs..."
                />
                <button type="submit" aria-label="Submit product search">
                  <Search size={18} aria-hidden="true" />
                </button>
              </div>
            </form>
          </details>

          <Link
            href="/cart"
            className={styles.iconLink}
            aria-label="Shopping cart"
            title="Shopping cart"
          >
            <ShoppingBag size={20} aria-hidden="true" />
          </Link>

          <Link href="/shop" className={styles.navCta}>
            Shop Now
          </Link>

          <details className={styles.mobileMenu}>
            <summary aria-label="Open navigation menu" title="Open menu">
              <Menu size={21} aria-hidden="true" />
            </summary>
            <div className={styles.mobileMenuPanel}>
              {navigationLinks.map((item) => (
                <Link key={item.label} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}

export default function ScrubsHero({
  options,
  fallbackImage,
}: ScrubsHeroProps) {
  const defaultOption =
    options.find((option) => option.name === "Royal Blue") ?? options[0];
  const [selectedSlug, setSelectedSlug] = useState(defaultOption?.slug ?? "");
  const [usingFallbackImage, setUsingFallbackImage] = useState(false);
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const selectedOption = options.find(
    (option) => option.slug === selectedSlug,
  );
  const image =
    (usingFallbackImage
      ? selectedOption?.fallbackImage
      : selectedOption?.image) ??
    fallbackImage;
  const imageAlt =
    selectedOption?.productName ?? "Krinay medical scrubs for healthcare professionals";

  return (
    <>
      <section className={styles.hero} aria-labelledby="scrubs-hero-heading">
        <div className={styles.cloudLayer} aria-hidden="true" />
        <LandingNavigation />
        <div className={styles.heroContent}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>For the warriors like you</p>
            <h1 className={styles.heroTitle} id="scrubs-hero-heading">
              <span>Scrubs Designed</span>
              <span>for the Warriors</span>
              <span>Like You.</span>
            </h1>
            <p className={styles.heroText}>
              Premium medical scrubs engineered for comfort, confidence and
              long shifts.
            </p>
            <div className={styles.heroActions}>
              <Link href="#products" className={styles.primaryButton}>
                Explore Collection <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link href="/shop" className={styles.secondaryHeroButton}>
                Shop Now
              </Link>
            </div>
          </div>

          <div className={styles.heroVisual}>
            {image && !imageUnavailable ? (
              <Image
                key={image}
                src={image}
                alt={imageAlt}
                width={1200}
                height={1800}
                sizes="(max-width: 700px) 90vw, (max-width: 1100px) 52vw, 46vw"
                priority
                onError={() => {
                  if (
                    !usingFallbackImage &&
                    selectedOption?.fallbackImage &&
                    selectedOption.fallbackImage !== image
                  ) {
                    setUsingFallbackImage(true);
                  } else {
                    setImageUnavailable(true);
                  }
                }}
                className={styles.heroImage}
              />
            ) : (
              <div
                className={styles.imageFallback}
                role="img"
                aria-label={`${imageAlt}; image unavailable`}
              >
                <span>KRINAY SCRUBS</span>
                <span>Image temporarily unavailable</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={styles.colourPanel} aria-label="Choose a scrub colour">
        <div className={styles.colourPanelHeader}>
          <div>
            <p className={styles.eyebrow}>Find your colour</p>
            <p className={styles.selectedColour} aria-live="polite">
              {selectedOption
                ? `Selected: ${selectedOption.name}`
                : "Explore available colours"}
            </p>
          </div>
          {selectedOption && (
            <Link
              href={`/product/${selectedOption.slug}`}
              className={styles.selectedColourLink}
            >
              Shop {selectedOption.name}{" "}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>

        {options.length > 0 ? (
          <div className={styles.colourScroll}>
            <div className={styles.colourOptions} role="group" aria-label="Scrub colours">
              {options.map((option) => {
                const isSelected = option.slug === selectedSlug;

                return (
                  <button
                    key={option.slug}
                    type="button"
                    className={`${styles.colourOption} ${
                      isSelected ? styles.colourOptionSelected : ""
                    }`}
                    onClick={() => {
                      setSelectedSlug(option.slug);
                      setUsingFallbackImage(false);
                      setImageUnavailable(false);
                    }}
                    aria-pressed={isSelected}
                    aria-label={`Show ${option.name} scrubs`}
                  >
                    <span
                      className={styles.colourDot}
                      style={{
                        backgroundColor: colourSwatches[option.name],
                      }}
                      aria-hidden="true"
                    />
                    <span>{option.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className={styles.noColours}>
            Visit the shop to explore currently listed scrub colours.
          </p>
        )}
      </section>
    </>
  );
}
