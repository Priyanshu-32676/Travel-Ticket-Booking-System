import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const canObserve = () => typeof IntersectionObserver === 'function';
export const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

// True while the element is on the screen. Decorative loops run only then.
export function useOnScreen() {
  const ref = useRef(null);
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!canObserve() || !ref.current) return undefined;
    const o = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, on];
}

// One observer for all sections that slide in. What is on the screen when the page opens is never hidden.
let shared;
function observer() {
  shared ||= new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.remove('reveal-wait');
    shared.unobserve(e.target);
  }), { rootMargin: '0px 0px -8% 0px' });
  return shared;
}
export function useReveal() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !canObserve() || lessMotion() || el.getBoundingClientRect().top < window.innerHeight) return undefined;
    el.classList.add('reveal', 'reveal-wait');
    observer().observe(el);
    return () => { shared?.unobserve(el); el.classList.remove('reveal-wait'); };
  }, []);
  return ref;
}
