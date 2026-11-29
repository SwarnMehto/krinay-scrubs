"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
} from "lucide-react";
import { useState } from "react";

import HeroModelUnderline from "@/components/home/HeroModelUnderline";
import styles from "./ScrubsLandingPage.module.css";

export type ScrubsHeroColourOption = {
  name: string;
  slug: string;
  productName: string;
  image: string;
  aspectRatio: number;
  visibleWidth: number;
  horizontalOffset: number;
  fallbackImage?: string;
};

type ScrubsHeroProps = {
  options: ScrubsHeroColourOption[];
  fallbackImage?: string;
};

const colourSwatches: Record<string, string> = {
  "Royal Blue": "#2563eb",
  "Airforce Blue": "#5f7898",
  Black: "#171717",
  Wine: "#881337",
  "Mediterranean Olive": "#657153",
};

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
  const imageAlt = selectedOption
    ? `Model wearing ${selectedOption.productName}`
    : "Krinay medical scrubs for healthcare professionals";

  return (
    <>
      <section className={styles.hero} aria-labelledby="scrubs-hero-heading">
        <div className={styles.cloudLayer} aria-hidden="true" />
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
            {image && !imageUnavailable && selectedOption && !usingFallbackImage && (
              <HeroModelUnderline
                aspectRatio={selectedOption.aspectRatio}
                visibleWidth={selectedOption.visibleWidth}
                horizontalOffset={selectedOption.horizontalOffset}
              />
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
