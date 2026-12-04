import { STORE_CONFIG } from "./store-config.generated.ts";

export type Tiers = readonly [number, number, number];

/** Total for `quantity` units: complete groups of 3 use the 3-unit price, the remainder uses its own tier. */
export function tierTotal(tiers: Tiers, quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error("invalid_quantity");
  const groups = Math.floor(quantity / 3);
  const remainder = quantity % 3;
  return groups * tiers[2] + (remainder === 0 ? 0 : tiers[remainder - 1]);
}

export function savingsVsSingles(unitPrice: number, tiers: Tiers, quantity: number): number {
  return Math.max(unitPrice * quantity - tierTotal(tiers, quantity), 0);
}

/** Whole-percent discount for a badge, e.g. 240 -> 119 = 50 (exact 50.4 rounded down, never overstated). */
export function discountPercent(regularPrice: number, price: number): number {
  if (regularPrice <= 0 || price >= regularPrice) return 0;
  return Math.floor((1 - price / regularPrice) * 100);
}

/** "علبة وحدة", "2 علب", "3 علب": boxes, never "pieces". */
export function boxesLabel(count: number): string {
  return count === 1 ? "علبة وحدة" : `${count} علب`;
}

/** Pack size pre-selected on every product page. */
export const DEFAULT_PACK_SIZE: number = STORE_CONFIG.default_pack_size;

/** Per-box price of a pack, rounded to the dirham; `exact` is false when rounding happened (e.g. 620 / 3). */
export function perUnitPrice(packTotal: number, count: number): { value: number; exact: boolean } {
  const raw = packTotal / count;
  return { value: Math.round(raw), exact: Number.isInteger(raw) };
}

/** "230 درهم للعلبة", or "~207 درهم للعلبة" when the division is not exact. */
export function formatPerUnit(packTotal: number, count: number): string {
  const { value, exact } = perUnitPrice(packTotal, count);
  return `${exact ? "" : "~"}${formatMad(value)} للعلبة`;
}

export function formatMad(value: number | null): string {
  if (value === null) return "كيتم التأكيد";
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} درهم`;
}
