// next/image loader: serves the WebP copies made by `npm run optimize-images` (static files,
// no image library needed on the server). Configured in next.config.ts (images.loaderFile).
import { optimizedSrc } from "./optimized-images.ts";

export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string {
  return optimizedSrc(src, width);
}
