"use client";

import Image from "next/image";
import { useState } from "react";

type HomeImageProps = {
  src: string;
  alt: string;
  fallback: string;
  className?: string;
  priority?: boolean;
};

export default function HomeImage({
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