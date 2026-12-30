export function scrollToElement(element) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  element?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
