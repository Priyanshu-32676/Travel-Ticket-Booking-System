// What search engines and link previews read about each public page. One list for the build, the sitemap and the running website.
// The address comes from Netlify (URL is the main domain), so a new domain needs no change here.
export const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://yatrasetu-travels.netlify.app').replace(/\/+$/, '');
export const SITE_NAME = 'YatraSetu Travels';

export const PAGES = {
  '/': { title: `${SITE_NAME} | Train and flight tickets, bike and car pooling`, description: 'Personal help for train and flight tickets in India, and shared bike and car rides. You see the full price before you pay.' },
  '/services': { title: `Services | ${SITE_NAME}`, description: 'Train and flight ticket booking with a clear quotation, digital tickets and refund tracking. Bus tickets are coming soon.' },
  '/bus': { title: `Bus tickets, coming soon | ${SITE_NAME}`, description: 'Bus booking is being prepared at YatraSetu. See what is planned and ask to be told when it opens.' },
  '/offers': { title: `Offers | ${SITE_NAME}`, description: 'Current offers on the service charge for train and flight tickets and on the RideMate platform fee, with their full terms.' },
  '/about': { title: `About us | ${SITE_NAME}`, description: 'YatraSetu Travels reviews each travel request, sends a quotation and delivers the ticket to your dashboard and e-mail.' },
  '/contact': { title: `Contact and support | ${SITE_NAME}`, description: 'Questions about a booking, a payment or a refund? Reach the YatraSetu support team by phone or e-mail.' },
  '/ridemate': { title: `RideMate, bike and car pooling | ${SITE_NAME}`, description: 'Find or offer a shared ride in India with members whose identity and vehicle papers were checked by our team.' },
  '/ridemate/policies': { title: `RideMate policies | ${SITE_NAME}`, description: 'The rules for riders, drivers, vehicles, payments, privacy and safety on RideMate, each on its own page.' },
  '/live-train-status': { title: `Live train status | ${SITE_NAME}`, description: 'Look up where a train is now and how late it runs, by train number.' },
  '/terms': { title: `Terms and Conditions | ${SITE_NAME}`, description: 'The terms for booking train and flight tickets through YatraSetu Travels.' },
  '/privacy': { title: `Privacy Policy | ${SITE_NAME}`, description: 'Which personal data YatraSetu Travels keeps, why, and how you can ask for a copy or its removal.' },
  '/refund-and-cancellation': { title: `Refund and Cancellation Policy | ${SITE_NAME}`, description: 'How to cancel a booking at YatraSetu Travels, when a refund is due and how it is paid.' },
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
  const tags = [['og:title', title], ['og:description', description], ['og:type', 'website'], ['og:site_name', SITE_NAME], ['og:locale', 'en_IN'], ['og:url', url], ['og:image', `${SITE_URL}/og.jpg`], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', 'A train, an aeroplane and a bus on the way through India']];
  return [`<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}" />`, `<link rel="canonical" href="${url}" />`,
    ...tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`), '<meta name="twitter:card" content="summary_large_image" />',
    ...(facts ? [`<script type="application/ld+json">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>`] : [])].join('\n    ');
}
