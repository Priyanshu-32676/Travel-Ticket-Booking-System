import large from '../assets/ridemate-hero.webp';
import small from '../assets/ridemate-hero-small.webp';
import largeAvif from '../assets/ridemate-hero.avif';
import smallAvif from '../assets/ridemate-hero-small.avif';

// 240px on phones is on purpose: their screens are sharp, and the small picture is enough for them.
export const HERO_SIZES = '(min-width: 1024px) 560px, 240px';
export const HERO_AVIF = `${smallAvif} 640w, ${largeAvif} 1120w`;
export const HERO = { src: large, srcSet: `${small} 640w, ${large} 1120w`, sizes: HERO_SIZES };
