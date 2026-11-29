"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Headphones,
  PackageCheck,
  RefreshCcw,
  ShieldCheck,
  Star,
  Truck,
  Users,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import ProductCard from "@/components/product/ProductCard";
import HeroModelUnderline from "@/components/home/HeroModelUnderline";
import {
  getAvailableClassicVNeckProductImage,
  products,
} from "@/data/products";
import {
  communityImages,
  homeCollections,
  homeTestimonials,
} from "@/data/homepage";
import { getHomeProductCollections } from "@/lib/home-product-collections";
import type { Product } from "@/types/product";

const trustBenefits = [
  {
    title: "Pan India Delivery",
    description: "Secure delivery through trusted courier partners.",
    icon: Truck,
  },
  {
    title: "Quality Assured",
    description: "Comfortable fabrics designed for long duty hours.",
    icon: BadgeCheck,
  },
  {
    title: "Easy Assistance",
    description: "Support for size, order and return-related queries.",
    icon: Headphones,
  },
  {
    title: "Secure Payment",
    description: "Protected online payments through Razorpay.",
    icon: ShieldCheck,
  },
];

const featuredReels = [
  {
    id: "reel-1",
    url: "https://www.instagram.com/reel/DdVyZt5zvjf/",
  },
  {
    id: "reel-2",
    url: "https://www.instagram.com/reel/DdN8yW2TXZR/",
  },
  {
    id: "reel-3",
    url: "https://www.instagram.com/reel/DeI073eTHSd/",
  },
  {
    id: "reel-4",
    url: "https://www.instagram.com/reel/DfZsyXSzqsg/",
  },
];

const institutionsServed = [
  "SGT",
  "SGT Medical College",
  "SKS Medical College",
  "KD Mathura Dental College",
  "SMSR Sharda University",
  "Action Balaji Hospital",
  "Rohilkhand Medical College",
  "Venkateshwar Medical College",
  "NIMS University Jaipur",
  "NIMS Noida",
  "ITS Dental College Ghaziabad",
  "Subharti Medical College Meerut",
];

const shopByColours = [
  {
    name: "Airforce",
    label: "Airforce",
    hex: "#385467",
    href: "/shop?colour=Airforce%20Blue",
    available: true,
  },
  {
    name: "Royal Blue",
    label: "Royal Blue",
    hex: "#0066D9",
    href: "/shop?colour=Royal%20Blue",
    available: true,
  },
  {
    name: "black",
    label: "black",
    hex: "#111827",
    href: "/shop?colour=Black",
    available: true,
  },
  {
    name: "Wine",
    label: "Wine",
    hex: "#8B1E3F",
    href: "/shop?colour=Wine",
    available: true,
  },
  {
    name: "Coffee",
    label: "Coffee",
    hex: "#6F4E37",
    href: "/shop?colour=Coffee",
    available: false,
  },
  {
    name: "Olive",
    label: "Olive",
    hex: "#808000",
    href: "/shop?colour=Olive",
    available: true,
  },
];

const classicVNeckColours = [
  { name: "Black", hex: "#000000" },
  { name: "Navy Blue", hex: "#16375b" },
  { name: "Purple", hex: "#7e22ce" },
  { name: "Fuchsia Berry", hex: "#c026d3" },
  { name: "Steel Grey", hex: "#515866" },
  { name: "Lavender", hex: "#c4b5fd" },
];


export default function HomePageClient() {
  const [shopByColourGender, setShopByColourGender] =
    useState<"Women" | "Men">("Women");
  const scrubProducts = products.filter(
    (product) => product.category !== "Lab Coats",
  );
  const { newLaunchProducts, newArrivals } =
    getHomeProductCollections(products);

  const bestsellers = [...scrubProducts]
    .sort((firstProduct, secondProduct) => {
      return secondProduct.rating - firstProduct.rating;
    })
    .slice(0, 4);

  const womenProducts = scrubProducts
    .filter((product) => product.category === "Women")
    .slice(0, 4);

  const menProducts = scrubProducts
    .filter((product) => product.category === "Men")
    .slice(0, 4);

  return (
    <>
      <HeroSection />

      <TrustStrip />

      <ShopByColourSection
        gender={shopByColourGender}
        onGenderChange={setShopByColourGender}
      />

      <CollectionSection />

      <ProductSection
        eyebrow="Just Dropped"
        title="New Launch"
        description="Discover newly launched designs from the Krinay catalog."
        href="/shop?collection=new-arrivals"
        products={newLaunchProducts}
      />

      <ProductSection
        eyebrow="Just Dropped"
        title="New Arrivals"
        description="Explore the latest Krinay medical scrub designs."
        href="/shop"
        products={newArrivals}
      />

      <ProductSection
        eyebrow="Customer Favourites"
        title="Our Bestselling Scrubs"
        description="Professional scrub sets preferred by healthcare workers."
        href="/shop"
        products={bestsellers}
        background="soft"
      />

      <ProductSection
        eyebrow="Women’s Collection"
        title="Scrubs designed for her"
        description="Modern fits combining professional styling and all-day comfort."
        href="/shop?category=Women"
        products={womenProducts}
      />

      <ProductSection
        eyebrow="Men’s Collection"
        title="Performance scrubs for him"
        description="Functional, comfortable and professional scrub sets."
        href="/shop?category=Men"
        products={menProducts}
        background="soft"
      />

      <BusinessServicesSection />

      <WhyKrinaySection />

      <InstitutionsServedSection />

      <FeaturedReelsSection />

      <TestimonialsSection />

      <CommunitySection />

      <MobilePurchaseBar />
    </>
  );
}

function HeroSection() {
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
                href="/category/lab-coats"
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

function TrustStrip() {
  return (
    <section className="border-y border-[#eadada] bg-white">
      <div className="page-gutter mx-auto grid max-w-7xl divide-y divide-[#eadada] md:grid-cols-2 md:divide-x md:divide-y-0 lg:grid-cols-4">
        {trustBenefits.map((benefit) => {
          const Icon = benefit.icon;

          return (
            <article
              key={benefit.title}
              className="flex items-start gap-4 px-4 py-7"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fff0f0] text-[#922424]">
                <Icon size={20} />
              </div>

              <div>
                <h2 className="text-sm font-black text-black">
                  {benefit.title}
                </h2>

                <p className="mt-1 text-xs leading-5 text-black/55">
                  {benefit.description}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ShopByColourSection({
  gender,
  onGenderChange,
}: {
  gender: "Women" | "Men";
  onGenderChange: (gender: "Women" | "Men") => void;
}) {
  return (
    <section className="page-gutter bg-white py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Find your colour"
          title="Shop scrubs by colour"
          description="Explore scrub colours for women and men. Classic V-Neck shades are available only when that collection has an active product and verified product images."
          href="/shop"
          linkLabel="View All Scrubs"
        />

        <div className="mt-7 flex justify-center">
          <div
            aria-label="Choose a scrub collection"
            className="inline-flex rounded-full border border-[#eadada] bg-[#faf7f2] p-1"
            role="group"
          >
            {(["Women", "Men"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={gender === option}
                onClick={() => onGenderChange(option)}
                className={`min-h-11 rounded-full px-5 text-sm font-bold transition ${
                  gender === option
                    ? "bg-[#922424] text-white shadow-sm"
                    : "text-slate-700 hover:text-[#922424]"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {shopByColours.map((colour) => {
            const cardContent = (
              <>
                <div className="relative mx-auto w-fit">
  <span
    className="mx-auto block h-20 w-20 rounded-full border-4 border-white shadow-md ring-1 ring-black/10 transition group-hover:scale-105"
    style={{ backgroundColor: colour.hex }}
  />

  {!colour.available && (
    <span className="absolute -right-4 -top-3 rounded-full bg-[#922424] px-2.5 py-1 text-[9px] font-black uppercase tracking-wide text-white shadow-md">
      Coming Soon
    </span>
  )}
</div>

                <h3 className="mt-4 text-sm font-black text-black">
                  {colour.label}
                </h3>
              </>
            );

            if (!colour.available) {
              return (
                <div
                  key={colour.name}
                  aria-label={`${colour.label} coming soon`}
                  className="group rounded-2xl border border-[#eadada] bg-[#fffdfb] p-4 text-center"
                >
                  {cardContent}
                </div>
              );
            }

            return (
              <Link
                key={colour.name}
                href={colour.href}
                className="group rounded-2xl border border-[#eadada] bg-white p-4 text-center transition hover:-translate-y-1 hover:border-[#922424] hover:shadow-lg"
              >
                {cardContent}
              </Link>
            );
          })}
          {classicVNeckColours.map((colour) => {
            return (
              <ClassicVNeckColourCard
                key={`classic-${colour.name}`}
                colour={colour}
                gender={gender}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

function ClassicVNeckColourCard({
  colour,
  gender,
}: {
  colour: (typeof classicVNeckColours)[number];
  gender: "Women" | "Men";
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const productImage = getAvailableClassicVNeckProductImage(
    gender,
    colour.name,
  );
  const availableProduct =
    productImage && !imageFailed
      ? productImage
      : null;

  const isWomensClassicSwatch =
    gender === "Women" &&
    availableProduct !== null &&
    ["Black", "Navy Blue", "Purple"].includes(colour.name);

  const cardContent = isWomensClassicSwatch ? (
    <>
      <span
        aria-hidden="true"
        className="mx-auto block h-20 w-20 rounded-full border-4 border-white shadow-md ring-1 ring-black/10 transition group-hover:scale-105"
        style={{ backgroundColor: colour.hex }}
      />
      <h3 className="mt-4 text-sm font-black text-black">
        {colour.name}
      </h3>
      <p className="mt-1 text-[11px] font-semibold text-slate-500">
        Classic V-Neck
      </p>
    </>
  ) : (
    <>
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-[#faf7f2]">
        {availableProduct ? (
          <Image
            src={availableProduct.image}
            alt={`${gender} ${colour.name} Classic V-Neck scrubs`}
            fill
            sizes="(max-width: 640px) 42vw, (max-width: 1024px) 28vw, 16vw"
            className="object-cover object-top transition duration-500 group-hover:scale-[1.03]"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <span
              aria-hidden="true"
              className="h-20 w-20 rounded-full border-4 border-white shadow-md ring-1 ring-black/10"
              style={{ backgroundColor: colour.hex }}
            />
          </div>
        )}
        {!availableProduct && (
          <span className="absolute right-2 top-2 rounded-full bg-[#922424] px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wide text-white shadow-md">
            Coming Soon
          </span>
        )}
      </div>
      <h3 className="mt-3 text-sm font-black text-black">
        {colour.name}
      </h3>
      <p className="mt-1 text-[11px] font-semibold text-slate-500">
        Classic V-Neck
      </p>
    </>
  );

  if (!availableProduct) {
    return (
      <div
        aria-label={`${colour.name} Classic V-Neck for ${gender}, coming soon`}
        className="rounded-2xl border border-[#eadada] bg-[#fffdfb] p-4 text-center"
      >
        {cardContent}
      </div>
    );
  }

  return (
    <Link
      href={`/product/${availableProduct.product.slug}`}
      className="group rounded-2xl border border-[#eadada] bg-white p-4 text-center transition hover:-translate-y-1 hover:border-[#922424] hover:shadow-lg"
    >
      {cardContent}
    </Link>
  );
}

function CollectionSection() {
  return (
    <section className="page-gutter bg-[#fff7f7] py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Shop by collection"
          title="Scrubs for every professional"
          description="Explore Krinay’s focused collections for women and men."
        />

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {homeCollections.map((collection) => (
            <Link
              key={collection.title}
              href={collection.href}
              className="group relative min-h-[500px] overflow-hidden rounded-[2rem] bg-[#ead7d7]"
            >
              <HomeImage
                src={collection.image}
                alt={collection.title}
                fallback={`Add ${collection.title} image`}
                className="object-cover transition duration-700 group-hover:scale-105"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-7 text-white sm:p-9">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/75">
                  {collection.eyebrow}
                </p>

                <h3 className="mt-3 text-3xl font-black sm:text-4xl">
                  {collection.title}
                </h3>

                <p className="mt-3 max-w-md text-sm leading-7 text-white/80">
                  {collection.description}
                </p>

                <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-black text-black transition group-hover:bg-[#922424] group-hover:text-white">
                  Shop Collection
                  <ArrowRight size={17} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

type ProductSectionProps = {
  eyebrow: string;
  title: string;
  description: string;
  href: string;
  products: Product[];
  background?: "white" | "soft";
};

function ProductSection({
  eyebrow,
  title,
  description,
  href,
  products: sectionProducts,
  background = "white",
}: ProductSectionProps) {
  if (sectionProducts.length === 0) {
    return null;
  }

  return (
    <section
      className={`page-gutter py-16 lg:py-20 ${
        background === "soft" ? "bg-[#fff7f7]" : "bg-white"
      }`}
    >
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
          href={href}
          linkLabel="View All"
        />

        <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
          {sectionProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
}

function BusinessServicesSection() {
  return (
    <section className="page-gutter bg-white py-16 lg:py-20">
      <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-2">
        <Link
          href="/bulk-order"
          className="group relative min-h-[410px] overflow-hidden rounded-[2rem] bg-[#922424]"
        >
          <HomeImage
            src="/images/home/bulk-order.jpg"
            alt="Krinay Scrubs bulk order"
            fallback="Add bulk-order team image"
            className="object-cover opacity-55 transition duration-700 group-hover:scale-105"
          />

          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-transparent" />

          <div className="absolute inset-0 flex max-w-xl flex-col justify-center p-7 text-white sm:p-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 backdrop-blur">
              <Users size={23} />
            </div>

            <p className="mt-6 text-xs font-bold uppercase tracking-[0.22em] text-white/75">
              Clinics, hospitals and teams
            </p>

            <h2 className="mt-3 text-3xl font-black sm:text-4xl">
              Need scrubs in bulk?
            </h2>

            <p className="mt-4 max-w-md text-sm leading-7 text-white/80">
              Request bulk pricing, team sizing assistance and coordinated
              scrub colours for your healthcare organisation.
            </p>

            <span className="mt-7 inline-flex w-fit items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-black text-black transition group-hover:bg-[#922424] group-hover:text-white">
              Request Bulk Order
              <ArrowRight size={17} />
            </span>
          </div>
        </Link>

        <Link
          href="/track-order"
          className="group flex min-h-[410px] flex-col justify-between rounded-[2rem] border border-[#eadada] bg-[#fff7f7] p-7 transition hover:border-[#922424] sm:p-10"
        >
          <div>
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#922424] text-white">
              <PackageCheck size={23} />
            </div>

            <p className="mt-6 text-xs font-bold uppercase tracking-[0.22em] text-[#922424]">
              Delivery updates
            </p>

            <h2 className="mt-3 text-3xl font-black text-black sm:text-4xl">
              Track your Krinay order
            </h2>

            <p className="mt-4 max-w-md text-sm leading-7 text-black/60">
              Use your order number and registered phone number to check your
              order and shipment status.
            </p>
          </div>

          <div className="mt-8 flex items-center justify-between rounded-2xl border border-[#e6cccc] bg-white p-5">
            <div>
              <p className="text-xs font-semibold text-black/45">
                Track status
              </p>
              <p className="mt-1 font-black text-black">
                Confirmed → Shipped → Delivered
              </p>
            </div>

            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#922424] text-white transition group-hover:translate-x-1">
              <ArrowRight size={19} />
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}

function WhyKrinaySection() {
  const benefits = [
    {
      title: "Designed for long shifts",
      description:
        "Comfortable fits that support movement throughout demanding workdays.",
      icon: BadgeCheck,
    },
    {
      title: "Functional storage",
      description:
        "Useful pockets for everyday medical tools and personal essentials.",
      icon: PackageCheck,
    },
    {
      title: "Professional appearance",
      description:
        "Clean, modern designs created for clinics and healthcare teams.",
      icon: ShieldCheck,
    },
    {
      title: "Customer assistance",
      description:
        "Support for product selection, order updates and bulk requirements.",
      icon: Headphones,
    },
  ];

  return (
    <section className="page-gutter bg-black py-16 text-white lg:py-20">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#d99b9b]">
            The Krinay difference
          </p>

          <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
            For the warriors like you, not ordinary workwear.
          </h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {benefits.map((benefit) => {
            const Icon = benefit.icon;

            return (
              <article
                key={benefit.title}
                className="rounded-2xl border border-white/15 bg-white/5 p-6"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#922424] text-white">
                  <Icon size={20} />
                </div>

                <h3 className="mt-5 text-lg font-black">{benefit.title}</h3>

                <p className="mt-3 text-sm leading-7 text-white/60">
                  {benefit.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// =========================
// INSTITUTIONS SERVED SECTION
// =========================
function InstitutionsServedSection() {
  return (
    <section className="page-gutter overflow-hidden border-y border-[#eadada]/70 bg-[#fbf8f2] py-14 sm:py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <header className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#922424] sm:text-xs">
              <span
                className="h-px w-6 bg-[#922424]/50"
                aria-hidden="true"
              />
              TRUSTED BY HEALTHCARE PROFESSIONALS
              <span
                className="h-px w-6 bg-[#922424]/50"
                aria-hidden="true"
              />
            </p>

            <h2 className="mt-4 text-3xl font-black uppercase tracking-[0.04em] text-slate-950 sm:text-4xl lg:text-5xl">
              INSTITUTIONS SERVED
            </h2>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
              Trusted by healthcare professionals and institutions.
              Proud to be part of the journeys that care for others.
            </p>
          </header>

          <div className="mx-auto mt-8 max-w-full rounded-2xl border border-[#eadada] bg-white/75 py-2 shadow-sm sm:mt-10 sm:py-3">
            <div
              className="institutions-marquee max-w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="region"
              aria-label="Institutions served"
              tabIndex={0}
            >
              <div className="institutions-marquee-track flex w-max items-center py-1">
                {[0, 1].map((copyIndex) => (
                  <div
                    key={`institution-marquee-${copyIndex}`}
                    className="flex shrink-0 items-center gap-3 px-3 sm:gap-4 sm:px-4"
                    aria-hidden={copyIndex === 1}
                  >
                    {institutionsServed.map((institution, index) => (
                      <div
                        key={`${copyIndex}-${institution}-${index}`}
                        className="flex shrink-0 snap-start items-center gap-3 sm:gap-4"
                      >
                        <span className="whitespace-nowrap rounded-full border border-[#922424]/25 bg-[#fbf8f2] px-4 py-2.5 text-[13px] font-bold text-slate-900 transition-colors hover:border-[#922424]/60 sm:px-5 sm:py-3 sm:text-sm">
                          {institution}
                        </span>
                        <span
                          className="h-1 w-1 shrink-0 rounded-full bg-[#922424]/50"
                          aria-hidden="true"
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      <style jsx>{`
        @keyframes institutions-marquee-scroll {
          from {
            transform: translateX(0);
          }
          to {
            transform: translateX(-50%);
          }
        }

        .institutions-marquee-track {
          animation: institutions-marquee-scroll 60s linear infinite;
        }

        .institutions-marquee:hover .institutions-marquee-track,
        .institutions-marquee:focus-within .institutions-marquee-track,
        .institutions-marquee:active .institutions-marquee-track {
          animation-play-state: paused;
        }

        @media (prefers-reduced-motion: reduce) {
          .institutions-marquee-track {
            animation: none;
            transform: none;
          }
        }
      `}</style>
    </section>
  );
}

// =========================
// FEATURED REELS SECTION
// =========================
function FeaturedReelsSection() {
  const reelsRef = useRef<HTMLDivElement>(null);
  const [reelsAtStart, setReelsAtStart] = useState(true);
  const [reelsAtEnd, setReelsAtEnd] = useState(false);

  const getEmbedUrl = (reelUrl: string) => {
    const cleanUrl = reelUrl.trim().replace(/\/$/, "");
    if (!cleanUrl) return "";

    return cleanUrl.includes("/embed") ? cleanUrl : `${cleanUrl}/embed`;
  };

  const updateReelScrollState = useCallback(() => {
    const container = reelsRef.current;
    if (!container) return;

    setReelsAtStart(container.scrollLeft <= 1);
    setReelsAtEnd(
      container.scrollWidth - container.clientWidth - container.scrollLeft <=
        1,
    );
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(updateReelScrollState);
    window.addEventListener("resize", updateReelScrollState);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateReelScrollState);
    };
  }, [updateReelScrollState]);

  const scrollReels = (direction: -1 | 1) => {
    const container = reelsRef.current;
    if (!container) return;

    container.scrollBy({
      left: container.clientWidth * direction,
      behavior: "smooth",
    });
  };

  return (
    <section className="page-gutter overflow-hidden bg-white py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="INSTAGRAM"
          title="FEATURED REELS"
          description="Real moments. Real healthcare professionals. Real Krinay."
        />

        <div className="mt-8 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => scrollReels(-1)}
            disabled={reelsAtStart}
            aria-label="Show previous Instagram Reels"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#922424]/20 bg-white text-[#922424] transition hover:bg-[#922424] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            onClick={() => scrollReels(1)}
            disabled={reelsAtEnd}
            aria-label="Show next Instagram Reels"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#922424]/20 bg-white text-[#922424] transition hover:bg-[#922424] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={20} />
          </button>
        </div>

        <div
          ref={reelsRef}
          onScroll={updateReelScrollState}
          className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-smooth touch-pan-x pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Featured Instagram Reels"
        >
          {featuredReels.map((reel, index) => {
            const embedUrl = getEmbedUrl(reel.url);

            return (
              <article
                key={reel.id}
                className="w-[82%] shrink-0 snap-start overflow-hidden rounded-2xl border border-[#eadada] bg-white shadow-sm sm:w-auto sm:basis-[calc((100%_-_1rem)/2)] lg:basis-[calc((100%_-_3rem)/4)]"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-[#f4eee8]">
                  {embedUrl ? (
                    <iframe
                      src={embedUrl}
                      title={`Instagram Reel ${index + 1}`}
                      className="absolute inset-0 h-full w-full"
                      allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                      allowFullScreen
                      loading="lazy"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center px-5 text-center">
                      <p className="text-sm font-medium text-[#922424]/70">
                        Instagram Reel unavailable
                      </p>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function TestimonialsSection() {
  return (
    <section className="page-gutter bg-[#fff7f7] py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Healthcare community"
          title="Loved by professionals"
          description="Feedback from people who need comfort and functionality every day."
        />

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {homeTestimonials.map((testimonial) => (
            <article
              key={testimonial.id}
              className="rounded-3xl border border-[#eadada] bg-white p-7"
            >
              <div className="flex items-center gap-1 text-[#922424]">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Star
                    key={index}
                    size={17}
                    fill={
                      index < testimonial.rating ? "currentColor" : "none"
                    }
                  />
                ))}
              </div>

              <p className="mt-6 text-sm leading-7 text-black/65">
                “{testimonial.review}”
              </p>

              <div className="mt-7 border-t border-[#eadada] pt-5">
                <h3 className="font-black text-black">{testimonial.name}</h3>
                <p className="mt-1 text-xs text-black/50">
                  {testimonial.role}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function CommunitySection() {
  return (
    <section className="page-gutter bg-white py-16 lg:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Krinay community"
          title="Made for warriors like you"
          description="Follow Krinay Scrubs for new launches, medical workwear inspiration and customer stories."
          href="https://www.instagram.com/krinayscrubs/"
          linkLabel="Follow on Instagram"
        />

        <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {communityImages.map((communityImage) => (
            <div
              key={communityImage.id}
              className="group relative aspect-square overflow-hidden rounded-2xl bg-[#ead7d7]"
            >
              <HomeImage
                src={communityImage.image}
                alt={communityImage.label}
                fallback={communityImage.label}
                className="object-cover transition duration-700 group-hover:scale-105"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 transition group-hover:opacity-100" />

              <p className="absolute inset-x-0 bottom-0 translate-y-full p-5 text-sm font-black text-white transition group-hover:translate-y-0">
                {communityImage.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function MobilePurchaseBar() {
  return (
    <div className="mobile-home-cta fixed inset-x-0 bottom-0 z-[60] grid grid-cols-2 gap-3 border-t border-[#eadada] bg-white px-4 pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] md:hidden">
      <Link
        href="/shop"
        className="flex min-h-12 items-center justify-center rounded-full bg-[#922424] px-4 text-base font-bold text-white"
      >
        Shop Now
      </Link>
      <a
        href="https://wa.me/919599443877?text=Hi%20Krinay%2C%20I%20need%20help%20choosing%20scrubs."
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center rounded-full border border-[#922424] bg-white px-4 text-base font-bold text-[#922424]"
      >
        WhatsApp
      </a>
    </div>
  );
}

type SectionHeadingProps = {
  eyebrow: string;
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
};

function SectionHeading({
  eyebrow,
  title,
  description,
  href,
  linkLabel,
}: SectionHeadingProps) {
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.22em] text-[#922424]">
          {eyebrow}
        </p>

        <h2 className="mt-3 text-3xl font-black tracking-tight text-black sm:text-4xl">
          {title}
        </h2>

        <p className="mt-3 max-w-2xl text-sm leading-7 text-black/60 sm:text-base">
          {description}
        </p>
      </div>

      {href && linkLabel && (
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-2 text-sm font-black text-[#922424] transition hover:text-[#701a1a]"
        >
          {linkLabel}
          <ArrowRight size={18} />
        </Link>
      )}
    </div>
  );
}

type HomeImageProps = {
  src: string;
  alt: string;
  fallback: string;
  className?: string;
  priority?: boolean;
};

function HomeImage({
  src,
  alt,
  fallback,
  className = "",
  priority = false,
}: HomeImageProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#f8eaea] to-[#ead1d1] p-6 text-center">
        <div>
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white text-3xl shadow-sm">
            🥼
          </div>

          <p className="mt-4 text-sm font-black text-[#922424]">
            {fallback}
          </p>
        </div>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      priority={priority}
      sizes="(max-width: 768px) 100vw, 50vw"
      className={className}
      onError={() => setHasError(true)}
    />
  );
}