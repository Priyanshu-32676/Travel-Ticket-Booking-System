import { DOMAIN } from './brand.ts';

// The one place where the server knows the address of the website: e-mail links and receipts.
// The secret APP_BASE_URL can name another one, for example for a test project.
export const SITE = `https://${DOMAIN}`;
// The first address. It only redirects, so nothing new may point there, even if the secret still names it.
export const FIRST_SITE = 'https://yatrasetu-travels.netlify.app';

export function siteFrom(value: string | undefined | null): string {
  try {
    const url = new URL(value || SITE);
    return url.protocol === 'https:' && url.hostname.includes('.') && url.origin !== FIRST_SITE ? url.origin : SITE;
  } catch { return SITE; }
}
export const siteUrl = () => siteFrom(Deno.env.get('APP_BASE_URL'));
