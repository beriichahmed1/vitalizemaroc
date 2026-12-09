import manifest from "./optimized-images.json" with { type: "json" };

type Entry = { width: number; height: number; base: string; widths: number[] };
const IMAGES = manifest as Record<string, Entry>;

/** Intrinsic size of an original image, for width/height (prevents layout shift). */
export function imageSize(src: string): { width: number; height: number } {
  const entry = IMAGES[src];
  if (!entry) throw new Error(`No optimized copies for ${src}: run npm run optimize-images`);
  return { width: entry.width, height: entry.height };
}

/** Smallest pre-generated WebP at least `width` px wide (or the largest one). Unknown src: unchanged. */
export function optimizedSrc(src: string, width: number): string {
  const entry = IMAGES[src];
  if (!entry) return src;
  const chosen = entry.widths.find((w) => w >= width) ?? entry.widths[entry.widths.length - 1];
  return `${entry.base}-${chosen}.webp`;
}
