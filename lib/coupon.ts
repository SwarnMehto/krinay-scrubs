export const COUPON_CODE = "SHUBHAM10";
export const COUPON_PERCENT = 10;

export function calculateCouponDiscount(
  requestedCode: string | null | undefined,
  eligibleSubtotal: number,
) {
  const couponCode = String(requestedCode ?? "")
    .trim()
    .toUpperCase();

  if (!couponCode) {
    return { couponCode: "", discount: 0 };
  }

  if (couponCode !== COUPON_CODE) {
    throw new Error("Invalid coupon code.");
  }

  if (!Number.isFinite(eligibleSubtotal) || eligibleSubtotal <= 0) {
    throw new Error("SHUBHAM10 cannot be applied to an empty cart.");
  }

  return {
    couponCode,
    discount:
      Math.round(((eligibleSubtotal * COUPON_PERCENT) / 100) * 100) / 100,
  };
}
