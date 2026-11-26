export type ShippingPaymentMethod = "prepaid" | "cod";

export function calculateShippingCharge(
  subtotal: number,
  discount: number,
) {
  if (subtotal <= 0) return 0;
  return Math.max(subtotal - discount, 0) > 1599 ? 0 : 99;
}

export function calculateCodCharge(
  subtotal: number,
  paymentMethod: ShippingPaymentMethod,
) {
  return subtotal > 0 && paymentMethod === "cod" ? 100 : 0;
}

export function calculateOrderCharges(
  subtotal: number,
  discount: number,
  paymentMethod: ShippingPaymentMethod,
) {
  const discountedSubtotal = Math.max(subtotal - discount, 0);
  const shippingCharge = calculateShippingCharge(subtotal, discount);
  const codCharge = calculateCodCharge(subtotal, paymentMethod);
  return {
    discountedSubtotal,
    shippingCharge,
    codCharge,
    total: discountedSubtotal + shippingCharge + codCharge,
  };
}
