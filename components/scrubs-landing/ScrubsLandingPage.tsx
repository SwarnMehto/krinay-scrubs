import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Check,
  ShieldCheck,
  Star,
  Truck,
} from "lucide-react";

import type { HomeTestimonial } from "@/data/homepage";
import { isProductComingSoon } from "@/lib/product-availability";
import { getScrubSetBasePrice } from "@/lib/scrub-pricing";
import type { Product } from "@/types/product";

import imageStyles from "../product/ProductImage.module.css";
import ScrubsHero, {
  type ScrubsHeroColourOption,
} from "./ScrubsHero";
import styles from "./ScrubsLandingPage.module.css";

type ScrubsLandingPageProps = {
  products: Product[];
  testimonials: HomeTestimonial[];
};

const colourValues: Record<string, string> = {
  "Airforce Blue": "#5f7898",
  Black: "#171717",
  "Fuchsia Berry": "#c026d3",
  Lavender: "#c4b5fd",
  "Mediterranean Olive": "#657153",
  "Navy Blue": "#16375b",
  Olive: "#657153",
  Purple: "#7e22ce",
  "Royal Blue": "#2563eb",
  "Steel Grey": "#515866",
  Wine: "#881337",
};

const faqs = [
  {
    question: "What sizes are available?",
    answer:
      "Sizes vary by style. Each product page lists its available sizes and lets you choose before adding the item to your cart.",
  },
  {
    question: "Which scrub colours can I choose from?",
    answer:
      "Available colours are shown on each product page. The collection above links to the product styles and colour options currently listed in Krinay’s catalogue.",
  },
  {
    question: "Can I buy only the scrub top or bottom?",
    answer:
      "Some styles offer the top and bottom separately as well as a complete set. The available purchase options are shown on that style’s product page.",
  },
  {
    question: "Is there an additional charge for XXL and above?",
    answer:
      "Scrub sizes XXL and above include a ₹250 size surcharge where applicable. The product page updates the price for your selected size before you add it to your cart.",
  },
  {
    question: "How long does delivery usually take?",
    answer:
      "Orders are generally processed within 1–3 business days. Standard delivery usually takes approximately 3–8 business days after dispatch, depending on the destination and courier serviceability.",
  },
  {
    question: "How much does shipping cost?",
    answer:
      "Any applicable shipping charge is shown at checkout. Free shipping may be offered when the order reaches the minimum value displayed on the website.",
  },
  {
    question: "Can I pay cash on delivery?",
    answer:
      "Cash on delivery is available only when eligible for your order and delivery address. The checkout shows the payment methods available after you enter your delivery details.",
  },
  {
    question: "Can I return or exchange a scrub set?",
    answer:
      "Eligible return or exchange requests should be submitted within 7 days of delivery. Items must be unused and meet the conditions in Krinay’s return policy; personalised or embroidered items may not qualify.",
  },
];

const featuredColourVariants = [
  {
    name: "Royal Blue",
    slug: "womens-athletic-scrub-set-royal-blue",
    image: "/images/scrubs-landing/floating-royal-blue.webp",
    aspectRatio: 555 / 1615,
    visibleWidth: 0.96757,
    horizontalOffset: 0,
  },
  {
    name: "Airforce Blue",
    slug: "womens-athletic-scrub-set-airforce-blue",
    image: "/images/scrubs-landing/floating-airforce-blue.webp",
    aspectRatio: 545 / 1658,
    visibleWidth: 0.96514,
    horizontalOffset: -0.00092,
  },
  {
    name: "Black",
    slug: "womens-athletic-scrub-set-black",
    image: "/images/scrubs-landing/floating-black.webp",
    aspectRatio: 522 / 1629,
    visibleWidth: 0.96169,
    horizontalOffset: 0,
  },
  {
    name: "Wine",
    slug: "womens-athletic-scrub-set-wine",
    image: "/images/scrubs-landing/floating-wine.webp",
    aspectRatio: 646 / 2000,
    visibleWidth: 0.98452,
    horizontalOffset: 0,
  },
  {
    name: "Mediterranean Olive",
    slug: "womens-athletic-scrub-set-mediterranean-olive",
    image: "/images/scrubs-landing/floating-olive.webp",
    aspectRatio: 469 / 1421,
    visibleWidth: 0.96162,
    horizontalOffset: 0.00213,
  },
] as const;

function getColours(products: Product[]) {
  const colours = new Map<string, string>();

  for (const product of products) {
    for (const colour of getProductColours(product)) {
      const key = colour.trim();
      if (key && !colours.has(key.toLowerCase())) {
        colours.set(key.toLowerCase(), key);
      }
    }
  }

  return [...colours.values()].sort((first, second) =>
    first.localeCompare(second),
  );
}

function getHeroColourOptions(products: Product[]) {
  return featuredColourVariants.flatMap(
    ({ name, slug, image, aspectRatio, visibleWidth, horizontalOffset }): ScrubsHeroColourOption[] => {
      const product = products.find(
        (item) =>
          item.slug === slug &&
          item.gender === "Women" &&
          item.inStock,
      );

      return product
        ? [
            {
              name,
              slug: product.slug,
              productName: product.name,
              image,
              aspectRatio,
              visibleWidth,
              horizontalOffset,
              fallbackImage: product.image,
            },
          ]
        : [];
    },
  );
}

function getProductColours(product: Product) {
  return product.colors.filter(
    (colour) => colour.trim().toLowerCase() !== "more colours coming soon",
  );
}

function formatPrice(value: number) {
  return `₹${value.toLocaleString("en-IN")}`;
}

function ProductTile({ product }: { product: Product }) {
  const price = getScrubSetBasePrice(product);
  const mrp = Number(product.setOriginalPrice ?? product.originalPrice ?? 0);
  const colours = getProductColours(product);
  const isComingSoon = isProductComingSoon(product);

  return (
    <article className={styles.productCard}>
      <Link
        href={`/product/${product.slug}`}
        className={styles.productImageLink}
        aria-label={`View ${product.name}`}
      >
        <Image
          src={product.image}
          alt={`${product.name} medical scrub`}
          width={720}
          height={900}
          sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 30vw"
          loading="lazy"
          className={`${styles.productImage} ${isComingSoon ? imageStyles.comingSoonImage : ""}`}
        />
        {isComingSoon && (
          <span className={styles.productComingSoonBadge}>
            Coming Soon
          </span>
        )}
      </Link>
      <div className={styles.productInfo}>
        <p className={styles.productMeta}>
          {product.gender ?? "Medical"} · {product.style.replace("-", " ")}
        </p>
        <h3 className={styles.productName}>
          <Link href={`/product/${product.slug}`}>{product.name}</Link>
        </h3>
        <p className={styles.productDescription}>
          {product.shortDescription}
        </p>

        {colours.length > 0 && (
          <div className={styles.productColours}>
            <span className={styles.optionLabel}>Colours</span>
            <div className={styles.colourLinks}>
              {colours.map((colour) => (
                <Link
                  key={colour}
                  href={`/product/${product.slug}?color=${encodeURIComponent(colour)}`}
                  className={styles.colourLink}
                  title={`View ${product.name} in ${colour}`}
                >
                  <span
                    className={styles.swatch}
                    style={{
                      backgroundColor: colourValues[colour] ?? "#922424",
                    }}
                    aria-hidden="true"
                  />
                  {colour}
                </Link>
              ))}
            </div>
          </div>
        )}

        <p className={styles.sizes}>
          <span className={styles.optionLabel}>Sizes</span>
          <span>{product.sizes.join(" · ")}</span>
        </p>

        <div className={styles.priceRow}>
          <span className={styles.price}>{formatPrice(price)}</span>
          {mrp > price && (
            <span className={styles.mrp}>
              MRP <del>{formatPrice(mrp)}</del>
            </span>
          )}
        </div>
        <p
          className={
            product.inStock && !isComingSoon
              ? styles.stockAvailable
              : styles.stockUnavailable
          }
        >
          {isComingSoon
            ? "Coming Soon"
            : product.inStock
              ? "Available to order"
              : "Currently unavailable"}
        </p>
        {isComingSoon ? (
          <span
            role="status"
            className={`${styles.productCta} ${styles.productCtaDisabled}`}
          >
            Coming Soon
          </span>
        ) : (
          <Link
            href={`/product/${product.slug}`}
            className={styles.productCta}
            aria-label={`Choose a size and shop ${product.name}`}
          >
            Choose size & shop <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  );
}

export default function ScrubsLandingPage({
  products,
  testimonials,
}: ScrubsLandingPageProps) {
  const featuredProduct =
    products.find((product) => product.inStock && product.isBestseller) ??
    products[0];
  const colours = getColours(products);
  const heroColourOptions = getHeroColourOptions(products);

  return (
    <div className={styles.page}>
      <ScrubsHero
        options={heroColourOptions}
        fallbackImage={featuredProduct?.image}
      />

      <section className={styles.trustBar} aria-label="Shopping information">
        <div>
          <ShieldCheck size={20} aria-hidden="true" />
          <span>Secure checkout</span>
        </div>
        <div>
          <Truck size={20} aria-hidden="true" />
          <span>Delivery across India</span>
        </div>
        <div>
          <Check size={20} aria-hidden="true" />
          <span>Product-specific sizes</span>
        </div>
      </section>

      <section className={styles.storySection}>
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Built around the shift</p>
          <h2>Comfort should keep pace with your day.</h2>
        </div>
        <div className={styles.storyCopy}>
          <p>
            Long hours call for clothing that feels right through rounds,
            appointments and the moments in between. Krinay brings together
            medical scrub styles with considered fits and useful details.
          </p>
          <p>
            Compare the fabric, fit and features listed for each product, then
            choose the style that works for you.
          </p>
        </div>
      </section>

      <section className={styles.benefitsSection}>
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>The details matter</p>
          <h2>Made to work with you.</h2>
        </div>
        <div className={styles.benefitGrid}>
          <article className={styles.benefitCard}>
            <span className={styles.benefitNumber}>01</span>
            <h3>Find your fit</h3>
            <p>
              Check each style’s listed fit and available size range before
              placing your order.
            </p>
          </article>
          <article className={styles.benefitCard}>
            <span className={styles.benefitNumber}>02</span>
            <h3>Choose your colour</h3>
            <p>
              Explore the colours shown for each product and open a style to
              see its colour-specific details.
            </p>
          </article>
          <article className={styles.benefitCard}>
            <span className={styles.benefitNumber}>03</span>
            <h3>See the product details</h3>
            <p>
              Review the listed fabric, fit, care instructions and features on
              the product page.
            </p>
          </article>
        </div>
      </section>

      <section className={styles.colourSection} id="colours">
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>Shop by colour</p>
          <h2>A shade for every kind of shift.</h2>
          <p>
            Colour availability varies by style. Choose a colour to see matching
            products in the shop.
          </p>
        </div>
        <div className={styles.colourGrid}>
          {colours.map((colour) => (
            <Link
              key={colour}
              href={`/shop?colour=${encodeURIComponent(colour)}`}
              className={styles.colourCard}
            >
              <span
                className={styles.colourDot}
                style={{
                  backgroundColor: colourValues[colour] ?? "#922424",
                }}
                aria-hidden="true"
              />
              <span>{colour}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.productsSection} id="products">
        <div className={styles.productSectionHeading}>
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>The Krinay collection</p>
            <h2>Find your scrubs.</h2>
            <p>
              Browse the styles currently in our product catalogue. Select a
              product to choose its colour and size.
            </p>
          </div>
          <Link href="/shop" className={styles.allProductsLink}>
            View full shop <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        {products.length > 0 ? (
          <div className={styles.productGrid}>
            {products.map((product) => (
              <ProductTile key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <p className={styles.emptyProducts}>
            No scrub products are available to display right now. Visit the{" "}
            <Link href="/shop">full shop</Link> to explore the collection.
          </p>
        )}
      </section>

      <section className={styles.stepsSection}>
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>From browse to order</p>
          <h2>Your next set, in a few steps.</h2>
        </div>
        <ol className={styles.stepsList}>
          <li>
            <span>01</span>
            <div>
              <h3>Pick your style</h3>
              <p>Compare the available scrub styles and colours.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Choose the size</h3>
              <p>
                Select your size and any available set, top or bottom option on
                the product page.
              </p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>Checkout as usual</h3>
              <p>
                Add your selection to the existing Krinay cart and complete
                checkout with the payment methods available for your order.
              </p>
            </div>
          </li>
        </ol>
        <Link href="/shop" className={styles.secondaryButton}>
          Browse products <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </section>

      {testimonials.length > 0 && (
        <section className={styles.testimonialsSection}>
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>From the Krinay community</p>
            <h2>In their own words.</h2>
          </div>
          <div className={styles.testimonialGrid}>
            {testimonials.map((testimonial) => (
              <figure className={styles.testimonialCard} key={testimonial.id}>
                <div
                  className={styles.rating}
                  aria-label={`${testimonial.rating} out of 5 stars`}
                >
                  {Array.from(
                    { length: testimonial.rating },
                    (_, index) => (
                      <Star
                        key={index}
                        size={14}
                        fill="currentColor"
                        aria-hidden="true"
                      />
                    ),
                  )}
                </div>
                <blockquote>“{testimonial.review}”</blockquote>
                <figcaption>
                  <strong>{testimonial.name}</strong>
                  <span>{testimonial.role}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className={styles.pricingSection}>
        <div>
          <p className={styles.eyebrow}>Clear product pricing</p>
          <h2>Know your price before you add to cart.</h2>
          <p>
            Product prices and MRP are shown on each style when provided.
            Applicable size pricing is calculated on the product page before
            you continue to checkout.
          </p>
          <Link href="#products" className={styles.textButton}>
            Compare scrub styles <ArrowDown size={17} aria-hidden="true" />
          </Link>
        </div>
        <div className={styles.pricingNote}>
          <span className={styles.pricingNoteIcon}>
            <ShieldCheck size={24} aria-hidden="true" />
          </span>
          <h3>Checkout stays familiar.</h3>
          <p>
            Your order uses Krinay’s existing cart, checkout and payment flow.
            Shipping charges and available payment methods are shown during
            checkout.
          </p>
        </div>
      </section>

      <section className={styles.faqSection} id="faqs">
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>Good to know</p>
          <h2>Frequently asked questions.</h2>
        </div>
        <div className={styles.faqList}>
          {faqs.map((faq, index) => (
            <details className={styles.faqItem} key={faq.question}>
              <summary>
                <span className={styles.faqNumber}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{faq.question}</span>
                <span className={styles.faqToggle} aria-hidden="true">
                  +
                </span>
              </summary>
              <p>{faq.answer}</p>
            </details>
          ))}
        </div>
        <p className={styles.policyLinks}>
          Read our <Link href="/shipping-policy">shipping policy</Link> and{" "}
          <Link href="/return-policy">return policy</Link> for full details.
        </p>
      </section>

      <section className={styles.finalCta}>
        <p className={styles.eyebrow}>For the warriors like you</p>
        <h2>Make room for a better shift.</h2>
        <p>
          Explore the collection and find a style that feels right for your
          workday.
        </p>
        <Link href="#products" className={styles.primaryButton}>
          Shop Krinay scrubs <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </section>

    </div>
  );
}
