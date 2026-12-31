// Where "Get help" goes: WhatsApp if the office uses it, then e-mail, then the contact page. Only the reference is passed on.
export function supportLink(settings, reference) {
  const text = reference ? `I need help with ${reference}` : 'I need help with my journey';
  if (settings?.site?.whatsapp) return { href: `https://wa.me/${settings.site.whatsapp}?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener noreferrer' };
  if (settings?.email) return { href: `mailto:${settings.email}?subject=${encodeURIComponent(text)}` };
  return { href: '/contact' };
}
// "5 h 20 min left", from the real end of the price.
export function timeLeft(iso, now = Date.now()) {
  const min = Math.floor((new Date(iso) - now) / 60000);
  if (!iso || min <= 0) return '';
  if (min < 60) return `${min} min left`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''} left`;
  return `${Math.floor(min / 1440)} days left`;
}
