import large from '../assets/ridemate-hero.webp';
import small from '../assets/ridemate-hero-small.webp';

// 240px on phones is on purpose: their screens are sharp, and the small picture is enough for them.
export const HERO = { src: large, srcSet: `${small} 640w, ${large} 1120w`, sizes: '(min-width: 1024px) 560px, 240px' };

// The picture starts to load together with the code of the page, not after it.
export function preloadHero() {
  const link = document.createElement('link');
  Object.assign(link, { rel: 'preload', as: 'image', imageSrcset: HERO.srcSet, imageSizes: HERO.sizes });
  link.setAttribute('fetchpriority', 'high');
  document.head.append(link);
}
