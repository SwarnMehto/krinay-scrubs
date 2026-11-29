import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import ProductCard from "@/components/product/ProductCard";
import { products } from "@/data/products";

type Props = {
  params: Promise<{ gender: string }>;
};

const collections = {
  men: { gender: "Men", title: "Men's Lab Coats" },
  women: { gender: "Women", title: "Women's Lab Coats" },
} as const;

function getCollection(gender: string) {
  if (gender === "men" || gender === "women") {
    return collections[gender];
  }
  notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { gender } = await params;
  const collection = getCollection(gender);

  return {
    title: collection.title,
    description: `Shop ${collection.title.toLowerCase()} for healthcare professionals at Krinay.`,
    alternates: {
      canonical: `https://www.krinay.in/lab-coats/${gender}`,
    },
  };
}

export default async function LabCoatCollectionPage({ params }: Props) {
  const { gender } = await params;
  const collection = getCollection(gender);
  const matchingProducts = products.filter(
    (product) =>
      product.category === "Lab Coats" &&
      product.productType === "lab-coat" &&
      product.gender === collection.gender,
  );

  return (
    <div className="bg-[#fffafa] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto max-w-7xl">
        <Link href="/lab-coats" className="text-sm font-bold text-[#922424] hover:underline">
          All Lab Coats
        </Link>
        <h1 className="mt-4 text-4xl font-black tracking-tight text-black sm:text-5xl">
          {collection.title}
        </h1>
        <p className="mt-4 text-base leading-7 text-black/65">
          Professional lab coats for everyday clinical use.
        </p>

        {matchingProducts.length > 0 ? (
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {matchingProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <p className="mt-10 text-black/65">No lab coats are currently available in this collection.</p>
        )}
      </div>
    </div>
  );
}
