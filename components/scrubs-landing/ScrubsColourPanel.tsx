"use client";

import Link from "next/link";
import {
  ArrowRight,
} from "lucide-react";
import { useState } from "react";

import styles from "./ScrubsLandingPage.module.css";

export type ScrubsColourOption = {
  name: string;
  slug: string;
};

type ScrubsColourPanelProps = {
  options: ScrubsColourOption[];
};

const colourSwatches: Record<string, string> = {
  "Royal Blue": "#2563eb",
  "Airforce Blue": "#5f7898",
  Black: "#171717",
  Wine: "#881337",
  "Mediterranean Olive": "#657153",
};

export default function ScrubsColourPanel({
  options,
}: ScrubsColourPanelProps) {
  const defaultOption =
    options.find((option) => option.name === "Royal Blue") ?? options[0];
  const [selectedSlug, setSelectedSlug] = useState(defaultOption?.slug ?? "");
  const selectedOption = options.find(
    (option) => option.slug === selectedSlug,
  );

  return (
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
                    }}
                    aria-pressed={isSelected}
                    aria-label={`Select ${option.name} scrubs`}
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
  );
}
