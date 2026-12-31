// The one place where the server knows the address of the website: e-mail links, receipts and the origins that may ask for maps.
// With an own domain: set the secret APP_BASE_URL to it. The Netlify address keeps working beside it.
export const NETLIFY_SITE = 'https://yatrasetu-travels.netlify.app';

export function siteFrom(value: string | undefined | null): string {
  try {
    const url = new URL(value || NETLIFY_SITE);
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.origin : NETLIFY_SITE;
  } catch { return NETLIFY_SITE; }
}
export const siteUrl = () => siteFrom(Deno.env.get('APP_BASE_URL'));
