import type { Quantity } from './types';

export function scaleQuantity(
  quantity: number | undefined,
  originalServings: number,
  targetServings: number,
): number | undefined {
  if (quantity == null || originalServings <= 0) return quantity;
  const scaled = quantity * (targetServings / originalServings);
  return Math.round(scaled * 100) / 100;
}

export function scaleQuantityValue(
  qty: Quantity,
  originalServings: number,
  targetServings: number,
): Quantity {
  return {
    ...qty,
    value: scaleQuantity(qty.value, originalServings, targetServings) ?? 0,
  };
}

const quantityFormatter = new Intl.NumberFormat('en-US', {
  maximumSignificantDigits: 3,
  useGrouping: false,
});

export function formatQuantity(qty: number): string {
  if (!Number.isFinite(qty)) return String(qty);
  if (qty === 0) return '0';
  return quantityFormatter.format(qty);
}
