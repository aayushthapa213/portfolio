import { media } from './env.ts';
/** The world's arrival veil needs the hero images; the landing no longer preloads them, so they start on hover or tap of "Explore my world". */
let done = false;
export function preloadWorldImages(): void {
  if (done) return;
  done = true;
  const portrait = media('(orientation: portrait)');
  for (const src of portrait ? ['/images/hero-village-phone.webp', '/images/hero-cave-phone.webp'] : ['/images/hero-village.webp', '/images/hero-cave-mouth.webp']) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = src;
    document.head.appendChild(link);
  }
}
