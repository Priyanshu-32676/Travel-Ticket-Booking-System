import large from '../assets/ridemate-hero.webp';
import small from '../assets/ridemate-hero-small.webp';
import { HERO_SIZES } from './rideHeroSizes';

// vite.config.js makes the picture load together with the first script of the page.
export const HERO = { src: large, srcSet: `${small} 640w, ${large} 1120w`, sizes: HERO_SIZES };
