"use client";

import { Star } from "lucide-react";
import { useId } from "react";

export default function StarSelector({ value, onChange, required = false }: {
  value: number;
  onChange: (value: number) => void;
  required?: boolean;
}) {
  const name = useId();
  return (
    <div>
      <div role="radiogroup" aria-label="Star rating" className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <label key={star} className="cursor-pointer rounded-lg p-1.5 focus-within:ring-2 focus-within:ring-[#922424]">
            <input
              type="radio"
              name={name}
              value={star}
              aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
              checked={value === star}
              onChange={() => onChange(star)}
              required={required}
              className="sr-only"
            />
            <Star size={26} aria-hidden="true" className={`motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 ${star <= value ? "text-[#922424]" : "text-slate-300"}`} fill={star <= value ? "currentColor" : "none"} />
          </label>
        ))}
      </div>
      <p className="mt-1 text-sm text-slate-600" aria-live="polite">
        {value ? `${value} out of 5 stars` : "No rating selected"}
      </p>
    </div>
  );
}
