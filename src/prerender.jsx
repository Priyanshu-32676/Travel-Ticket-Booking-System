// Runs during the build only (vite.config.js): turns the pages that are the same for everyone into finished HTML.
import './prerenderBrowser';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { AgencyProvider } from './context/AgencyContext';
import { AuthProvider } from './context/AuthContext';
import { TAGLINE } from './config/brand';
import { FAQS } from './pages/public/homeFaqs';
import AppRoutes from './routes/AppRoutes';
import { preloadPage } from './routes/publicPages';
import { isRideMateEnabled } from './services/rideFeatureFlag';
import { FINISHED, PAGES, SITE_NAME, SITE_URL, headFor } from './utils/seo';

const facts = {
  '/': { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME, slogan: TAGLINE, url: `${SITE_URL}/`, logo: `${SITE_URL}/icon-512.png`, image: `${SITE_URL}/og.jpg`, areaServed: 'IN' },
    { '@type': 'WebSite', url: `${SITE_URL}/`, name: SITE_NAME, alternateName: [`${SITE_NAME} Travel`, `${SITE_NAME} RideMate`, new URL(SITE_URL).host], inLanguage: 'en-IN', publisher: { '@id': `${SITE_URL}/#organization` } },
    { '@type': 'FAQPage', mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ] },
};

// A build with RideMate switched off (VITE_RIDEMATE_ENABLED) has no RideMate pages.
const open = Object.keys(PAGES).filter((path) => isRideMateEnabled() || !path.startsWith('/ridemate'));

export async function finishedPages() {
  const out = [];
  for (const path of open) {
    let body = '';
    if (FINISHED.includes(path)) {
      await preloadPage(path);
      body = renderToString(<StaticRouter location={path}><AuthProvider><AgencyProvider><AppRoutes /></AgencyProvider></AuthProvider></StaticRouter>);
      if (!body.includes('<h1')) throw new Error(`prerender: ${path} has no heading`);
    }
    out.push({ path, head: headFor(path, facts[path]), body });
  }
  return out;
}
export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${open.map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
export const robots = () => `# Private pages answer with "X-Robots-Tag: noindex" (netlify.toml).\nUser-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
