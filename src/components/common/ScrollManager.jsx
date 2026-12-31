import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// New pages open at the top. Back and Forward return to where the person was, also when the page content loads late.
export default function ScrollManager() {
  const { pathname, hash, key } = useLocation();
  const type = useNavigationType();
  const saved = useRef(new Map());
  const last = useRef(null);

  useEffect(() => {
    const save = () => saved.current.set(last.current, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);

  useEffect(() => { // same page, new query: carry the position over to the new history entry
    if (last.current !== key && !saved.current.has(key)) saved.current.set(key, last.path === pathname ? window.scrollY : 0);
    last.current = key;
    last.path = pathname;
  }, [key]);

  useEffect(() => {
    if (type !== 'POP') {
      if (!hash) window.scrollTo(0, 0);
      return undefined;
    }
    const y = saved.current.get(key);
    if (!y) return undefined;
    let tries = 0;
    let timer;
    const go = () => {
      window.scrollTo(0, y);
      tries += 1;
      if (Math.abs(window.scrollY - y) > 2 && tries < 20) timer = setTimeout(go, 100);
    };
    const stop = () => clearTimeout(timer); // the person is scrolling: leave them alone
    window.addEventListener('wheel', stop, { passive: true, once: true });
    window.addEventListener('touchmove', stop, { passive: true, once: true });
    go();
    return () => { stop(); window.removeEventListener('wheel', stop); window.removeEventListener('touchmove', stop); };
  }, [pathname]); // changes of only the query (filters, tabs) keep the position
  return null;
}
