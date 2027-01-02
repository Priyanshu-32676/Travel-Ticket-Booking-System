import { BRAND, COMPANY, DOMAIN } from '../config/brand';

// What search engines and link previews read about each public page. One list for the build, the sitemap and the running website.
// The address comes from Netlify (URL is the main domain), so a new domain needs no change here.
export const SITE_URL = (import.meta.env.VITE_SITE_URL || `https://${DOMAIN}`).replace(/\/+$/, '');
export const SITE_NAME = COMPANY;

export const PAGES = {
  '/': { title: `${SITE_NAME} | Bike and car pooling, train and flight tickets`, description: 'Share a bike or car ride with people going your way, to college, to work or to another city in India. Train and flight tickets too.' },
  '/services': { title: `Services | ${SITE_NAME}`, description: 'Train and flight ticket booking with a clear quotation, digital tickets and refund tracking. Bus tickets are coming soon.' },
  '/bus': { title: `Bus tickets, coming soon | ${SITE_NAME}`, description: `Bus booking is being prepared at ${BRAND}. See what is planned and ask to be told when it opens.` },
  '/offers': { title: `Offers | ${SITE_NAME}`, description: 'Current offers on the service charge for train and flight tickets and on the RideMate platform fee, with their full terms.' },
  '/about': { title: `About us | ${SITE_NAME}`, description: `${COMPANY} brings people on the same way together for shared bike and car rides, and helps with train and flight tickets.` },
  '/contact': { title: `Contact and support | ${SITE_NAME}`, description: `Questions about a booking, a payment or a refund? Reach the ${BRAND} support team by phone or e-mail.` },
  '/ridemate': { title: `RideMate, bike and car pooling | ${SITE_NAME}`, description: 'Find or offer a shared ride in India with members whose identity and vehicle papers were checked by our team.' },
  '/ridemate/policies': { title: `RideMate policies | ${SITE_NAME}`, description: 'The rules for riders, drivers, vehicles, payments, privacy and safety on RideMate, each on its own page.' },
  '/live-train-status': { title: `Live train status | ${SITE_NAME}`, description: 'Look up where a train is now and how late it runs, by train number.' },
  '/terms': { title: `Terms and Conditions | ${SITE_NAME}`, description: `The terms for booking train and flight tickets through ${COMPANY}.` },
  '/privacy': { title: `Privacy Policy | ${SITE_NAME}`, description: `Which personal data ${COMPANY} keeps, why, and how you can ask for a copy or its removal.` },
  '/delete-account': { title: `Delete your account | ${SITE_NAME}`, description: 'How to ask for the deletion of your account and personal data, what is deleted and what the law makes us keep.' },
  '/refund-and-cancellation': { title: `Refund and Cancellation Policy | ${SITE_NAME}`, description: `How to cancel a booking at ${COMPANY}, when a refund is due and how it is paid.` },
};
// Pages whose text is the same for everyone. The build writes them as finished pages, so they show before the program has loaded.
export const FINISHED = ['/', '/services', '/bus', '/about', '/contact', '/ridemate'];

export const plainPath = (path) => path.replace(/\/+$/, '') || '/';
// Everything that is not in the list above stays out of search engines, for example dashboards, tickets and shared trips.
export const isPublicPage = (path) => plainPath(path) in PAGES || /^\/ridemate\/policies\/[a-z-]+$/.test(plainPath(path));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function headFor(path, facts) {
  const { title, description } = PAGES[path];
  const url = `${SITE_URL}${path === '/' ? '/' : path}`;
  const tags = [['og:title', title], ['og:description', description], ['og:type', 'website'], ['og:site_name', SITE_NAME], ['og:locale', 'en_IN'], ['og:url', url], ['og:image', `${SITE_URL}/og.jpg`], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', 'A motorcycle and a car on a shared journey']];
  return [`<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}" />`, `<link rel="canonical" href="${url}" />`,
    ...tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`), '<meta name="twitter:card" content="summary_large_image" />',
    ...(facts ? [`<script type="application/ld+json">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>`] : [])].join('\n    ');
}
