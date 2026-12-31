import authAvif from '../assets/auth-hero.avif';
import authSmall from '../assets/auth-hero-small.avif';
import auth from '../assets/auth-hero.webp';
import contactAvif from '../assets/contact-hero.avif';
import contactSmall from '../assets/contact-hero-small.avif';
import contact from '../assets/contact-hero.webp';
import policyAvif from '../assets/policy-hero.avif';
import policySmall from '../assets/policy-hero-small.avif';
import policy from '../assets/policy-hero.webp';
import servicesAvif from '../assets/services-hero.avif';
import servicesSmall from '../assets/services-hero-small.avif';
import services from '../assets/services-hero.webp';

// The large pictures at the head of a page, 1080 by 720. AVIF is about a third of the size; WebP is for older browsers.
const hero = (src, large, small) => ({ src, avif: `${small} 640w, ${large} 1080w` });
export const AUTH_HERO = hero(auth, authAvif, authSmall);
export const CONTACT_HERO = hero(contact, contactAvif, contactSmall);
export const POLICY_HERO = hero(policy, policyAvif, policySmall);
export const SERVICES_HERO = hero(services, servicesAvif, servicesSmall);
