import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Shop Men's and Women's Lab Coats",
  description:
    "Explore Krinay lab coats for men and women, designed for healthcare professionals.",
  alternates: {
    canonical: "https://www.krinay.in/lab-coats",
  },
};

const collections = [
  {
    title: "Men's Lab Coats",
    description: "Professional lab coats designed for comfort throughout your working day.",
    image: "/images/products/lab-coats/male/01-full-front.jpg",
    alt: "Men's white medical lab coat",
    href: "/lab-coats/men",
  },
  {
    title: "Women's Lab Coats",
    description: "Comfortable, professional lab coats made for everyday clinical use.",
    image: "/images/products/lab-coats/female/01-full-front-v2.jpg",
    alt: "Woman wearing a white medical lab coat",
    href: "/lab-coats/women",
  },
];

export default function LabCoatsShoppingPage() {
  return (
    <div className="bg-[#fffafa] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#922424]">
          Krinay Scrubs
        </p>
        <h1 className="mt-3 text-4xl font-black tracking-tight text-black sm:text-5xl">
          Shop Lab Coats
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-black/65">
          Find professional lab coats for your healthcare journey.
        </p>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {collections.map((collection) => (
            <section
              key={collection.href}
              className="overflow-hidden rounded-3xl border border-[#eadada] bg-white"
            >
              <div className="relative aspect-[4/3] bg-[#fff3f3]">
                <Image
                  src={collection.image}
                  alt={collection.alt}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-contain"
                />
              </div>
              <div className="p-6 sm:p-8">
                <h2 className="text-2xl font-black text-black">{collection.title}</h2>
                <p className="mt-3 text-sm leading-7 text-black/65">
                  {collection.description}
                </p>
                <Link
                  href={collection.href}
                  aria-label={`Shop Now: ${collection.title}`}
                  className="mt-6 inline-flex rounded-full bg-[#922424] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#701a1a]"
                >
                  Shop Now
                </Link>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
