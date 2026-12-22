/** Media-query checks that also work where matchMedia is missing (tests, very old browsers). */
export const media = (query: string): boolean => typeof matchMedia === 'function' && matchMedia(query).matches;
export const reducedMotion = (): boolean => media('(prefers-reduced-motion: reduce)');
