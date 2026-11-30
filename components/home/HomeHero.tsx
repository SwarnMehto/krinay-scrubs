"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import HeroModelUnderline from "@/components/home/HeroModelUnderline";
import HomeImage from "@/components/home/HomeImage";

export default function HomeHero() {
  interface HeroSlide {
    id: string;
    imageSrc: string;
    imageAlt: string;
    badge: string;
    headline: string;
    description: string;
    ctaText: string;
    ctaHref: string;
    aspectRatio: number;
    visibleWidth: number;
    horizontalOffset: number;
  }

  const heroSlides: HeroSlide[] = [
    {
      id: "slide-1",
      imageSrc: "/images/home/hero-purple-cutout.png",
      aspectRatio: 1122 / 1402,
      visibleWidth: 0.55882,
      horizontalOffset: 0.01649,
      imageAlt: "Premium medical scrubs for healthcare professionals",
      badge: "Brand New",
      headline: "Scrubs That Work As Hard As You Do",
      description:
        "Discover premium medical scrubs designed for comfort, confidence and everyday performance throughout demanding healthcare shifts.",
      ctaText: "Explore Collection",
      ctaHref: "/shop",
    },
    {
      id: "slide-2",
      imageSrc: "/images/home/hero-floating-women.webp",
      aspectRatio: 1059 / 2000,
      visibleWidth: 0.98395,
      horizontalOffset: -0.00047,
      imageAlt: "Women's medical scrubs collection",
      badge: "For Her",
      headline: "Confidence In Every Shift",
      description:
        "Discover stylish women's medical scrubs with comfortable fits, practical details and a professional look designed for nursing and healthcare.",
      ctaText: "Shop Women's Scrubs",
      ctaHref: "/shop?category=Women",
    },
    {
      id: "slide-3",
      imageSrc: "/images/home/hero-floating-men.webp",
      aspectRatio: 1099 / 2000,
      visibleWidth: 0.98453,
      horizontalOffset: -0.00136,
      imageAlt: "Men's medical scrubs collection",
      badge: "For Him",
      headline: "Professional Comfort. Everyday Performance.",
      description:
        "Explore men's medical scrubs designed for healthcare professionals who need comfort and flexibility throughout long working hours.",
      ctaText: "Shop Men's Scrubs",
      ctaHref: "/shop?category=Men",
    },
    {
      id: "slide-4",
      imageSrc: "/images/home/hero-floating-olive-men.webp",
      aspectRatio: 453 / 1349,
      visibleWidth: 0.95585,
      horizontalOffset: 0,
      imageAlt: "Premium medical scrubs for doctors and nurses",
      badge: "Premium",
      headline: "Made For The People Who Care",
      description:
        "Find comfortable and professional medical uniforms for doctors, nurses and healthcare professionals across India.",
      ctaText: "Shop Now",
      ctaHref: "/shop",
    },
    {
      id: "slide-5",
      imageSrc: "/images/home/hero-floating-female-coat.webp",
      aspectRatio: 559 / 1447,
      visibleWidth: 0.96422,
      horizontalOffset: 0,
      imageAlt: "Woman wearing a Krinay white medical lab coat",
      badge: "Lab Coats",
      headline: "Professional Lab Coats For Every Healthcare Journey.",
      description:
        "Explore professional lab coats for doctors, medical students and healthcare professionals across India.",
      ctaText: "Explore Lab Coats",
      ctaHref: "/category/lab-coats",
    },
    {
      id: "slide-6",
      imageSrc: "/images/home/community-3.jpg",
      aspectRatio: 1086 / 1448,
      visibleWidth: 1,
      horizontalOffset: 0,
      imageAlt: "Woman wearing black medical scrubs",
      badge: "Black Scrubs",
      headline: "Confidence In Every Detail.",
      description:
        "Discover comfortable black medical scrubs designed for doctors, nurses and healthcare professionals who want a professional look throughout every shift.",
      ctaText: "Shop Black Scrubs",
      ctaHref: "/shop?colour=Black",
    },
    {
      id: "slide-7",
      imageSrc: "/images/home/hero-floating-olive-women.webp",
      aspectRatio: 1273 / 2000,
      visibleWidth: 0.99529,
      horizontalOffset: 0.00236,
      imageAlt: "Woman wearing olive medical scrubs",
      badge: "Olive Scrubs",
      headline: "Comfort For Every Shift.",
      description:
        "Explore medical scrubs designed for comfort and a professional look throughout your working day.",
      ctaText: "Shop Women's Scrubs",
      ctaHref: "/shop?category=Women",
    },
    {
      id: "slide-8",
      imageSrc: "/images/home/hero-floating-male-coat.webp",
      aspectRatio: 666 / 1111,
      visibleWidth: 0.97297,
      horizontalOffset: 0,
      imageAlt: "Man wearing a white medical lab coat",
      badge: "Lab Coats",
      headline: "Professional Lab Coats For Healthcare.",
      description:
        "Explore medical lab coats for doctors, students and healthcare professionals.",
      ctaText: "Explore Lab Coats",
      ctaHref: "/category/lab-coats",
    },
  ];

  const slideCount = heroSlides.length;

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isHovering, setIsHovering] = useState(false);
  const autoRotateTimerRef = useRef<NodeJS.Timeout | null>(null);
  const prefersReducedMotion = useRef(false);

  // Check accessibility preferences
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      prefersReducedMotion.current = true;
    }
  }, []);

  // Auto-rotate slides every 2 seconds
  useEffect(() => {
    // If reduced motion or hovering, don't set up interval
    if (prefersReducedMotion.current || isHovering) {
      if (autoRotateTimerRef.current !== null) {
        clearInterval(autoRotateTimerRef.current);
        autoRotateTimerRef.current = null;
      }
      return;
    }

    // Start the interval
    const timer = setInterval(() => {
      setCurrentSlide((current) => (current + 1) % slideCount);
    }, 2000);

    autoRotateTimerRef.current = timer;

    // Cleanup function
    return () => {
      if (timer !== null) {
        clearInterval(timer);
      }
    };
  }, [isHovering, slideCount]);

  const goToSlide = (index: number) => {
    setCurrentSlide(index);
  };

  const goToPreviousSlide = () => {
    setCurrentSlide((prev) => (prev - 1 + slideCount) % slideCount);
  };

  const goToNextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % slideCount);
  };

  const activeSlide = heroSlides[currentSlide];

  return (
    <section
      className="relative overflow-hidden bg-gradient-to-br from-[#fff7f7] via-white to-[#faf4f0]"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsHovering(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setIsHovering(false);
      }}
    >
      {/* Decorative background shapes */}
      <div className="pointer-events-none absolute -left-16 top-10 h-48 w-48 rounded-full bg-[#922424]/8 blur-3xl sm:-left-24 sm:h-72 sm:w-72" />
      <div className="pointer-events-none absolute -right-12 bottom-0 h-52 w-52 rounded-full bg-[#922424]/8 blur-3xl sm:-right-20 sm:h-80 sm:w-80" />

      <div className="page-gutter relative mx-auto max-w-7xl">
        {/* Main hero content */}
        <div className="relative min-h-screen grid gap-8 pt-6 pb-[72px] md:min-h-auto md:grid-cols-2 md:pb-[104px] lg:gap-12 lg:pb-[136px] items-center">
          {/* Left column - Marketing copy */}
          <div className="relative z-10 order-2 md:order-1 flex flex-col justify-center min-w-0">
            {/* Badge */}
            <span className="inline-flex max-w-fit items-center rounded-full border border-[#e7cece] bg-white px-4 py-2 text-xs font-black uppercase tracking-[0.08em] text-[#922424] shadow-sm sm:px-6 sm:py-3 sm:text-sm">
              {activeSlide.badge}
            </span>

            {/* Headline - with last word highlighted */}
            <h1 className="mt-6 max-w-2xl text-4xl font-black leading-tight tracking-tight text-black md:text-5xl lg:mt-8 lg:text-6xl">
              {activeSlide.headline.split(" ").map((word, i, arr) => (
                <span key={i}>
                  {i === arr.length - 1 ? (
                    <span className="text-[#922424]">{word}</span>
                  ) : (
                    word
                  )}{" "}
                </span>
              ))}
            </h1>

            {/* Description */}
            <p className="mt-4 max-w-xl text-base leading-relaxed text-black/70 sm:text-lg sm:leading-8 md:mt-6">
              {activeSlide.description}
            </p>

            {/* Shopping links remain available on every slide. */}
            <div className="mt-8 flex flex-wrap gap-3 md:mt-10">
              <Link
                href="/shop?category=Women"
                className="inline-flex items-center justify-center rounded-full bg-[#922424] px-5 py-3 font-black text-white transition hover:bg-[#701a1a]"
              >
                Shop For Her
              </Link>
              <Link
                href="/shop?category=Men"
                className="inline-flex items-center justify-center rounded-full border border-[#922424] bg-white px-5 py-3 font-black text-[#922424] transition hover:bg-[#fff7f7]"
              >
                Shop For Him
              </Link>
              <Link
                href="/lab-coats"
                className="inline-flex items-center justify-center rounded-full border border-[#922424] bg-white px-5 py-3 font-black text-[#922424] transition hover:bg-[#fff7f7]"
              >
                Doctors Lab Coats
              </Link>
            </div>
            <Link
              href={activeSlide.ctaHref}
              className="mt-4 inline-flex w-fit items-center gap-2 font-bold text-[#922424] hover:underline"
            >
              {activeSlide.ctaText}
              <ArrowRight size={18} />
            </Link>

            {/* Trust badges */}
            <div className="mt-8 flex flex-wrap gap-4 text-sm font-semibold text-black/60 md:mt-10">
              <span>✓ Premium Quality Fabric</span>
              <span>✓ Expert Crafted</span>
            </div>
          </div>

          {/* Right column - Image */}
          <div className="relative order-1 md:order-2 w-full h-96 md:h-[500px] lg:h-[600px]">
            {/* Slide container */}
            <div className="absolute inset-0">
              {heroSlides.map((slide, index) => (
                <div
                  key={slide.id}
                  aria-hidden={currentSlide !== index}
                  style={{ containerType: "size" }}
                  className={`absolute inset-0 transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${
                    currentSlide === index
                      ? "opacity-100"
                      : "opacity-0 pointer-events-none"
                  }`}
                >
                  <div className="absolute inset-x-0 top-0 bottom-3">
                    <HomeImage
                      src={slide.imageSrc}
                      alt={slide.imageAlt}
                      fallback="Medical scrubs model"
                      className="object-contain object-bottom w-full h-full"
                      priority={index === 0}
                    />
                  </div>
                  <div className="pointer-events-none absolute inset-0 -translate-y-2">
                    <HeroModelUnderline
                      aspectRatio={slide.aspectRatio}
                      visibleWidth={slide.visibleWidth}
                      horizontalOffset={slide.horizontalOffset}
                    />
                  </div>
                </div>
              ))}

              {/* Slide counter overlay */}
              <div className="absolute top-4 right-4 z-20 bg-black/40 backdrop-blur-sm px-3 py-2 rounded-full text-white text-sm font-semibold">
                {currentSlide + 1} / {heroSlides.length}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation controls */}
        <div className="relative z-20 flex items-center justify-between gap-4 mt-12 md:mt-0 md:absolute md:bottom-8 md:left-0 md:right-0 md:px-8">
          {/* Slide indicators */}
          <div className="flex gap-2">
            {heroSlides.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Go to slide ${index + 1}`}
                onClick={() => goToSlide(index)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  currentSlide === index
                    ? "w-8 bg-[#922424]"
                    : "w-2 bg-black/30 hover:bg-black/50"
                }`}
              />
            ))}
          </div>

          {/* Arrow buttons */}
          <div className="hidden sm:flex gap-2">
            <button
              type="button"
              aria-label="Previous slide"
              onClick={goToPreviousSlide}
              className="flex items-center justify-center h-12 w-12 rounded-full border-2 border-[#922424] bg-white text-[#922424] hover:bg-[#922424] hover:text-white transition"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              aria-label="Next slide"
              onClick={goToNextSlide}
              className="flex items-center justify-center h-12 w-12 rounded-full border-2 border-[#922424] bg-white text-[#922424] hover:bg-[#922424] hover:text-white transition"
            >
              <ChevronRight size={24} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

