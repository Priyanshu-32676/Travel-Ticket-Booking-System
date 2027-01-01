import { useEffect, useRef } from 'react';
import { RefreshCw } from 'lucide-react';

const FAR = 72; // pulled this far, letting go loads the page's data again

// Pull down at the top of a list to load it again, as in an app. It replaces the browser's own pull, which loads the whole website again.
export default function PullRefresh({ on, onRefresh }) {
  const ref = useRef(null);
  const again = useRef(onRefresh);
  useEffect(() => { again.current = onRefresh; });
  useEffect(() => {
    if (!on) return undefined;
    let y = null, x = 0, pulled = 0;
    const show = (d) => {
      pulled = d;
      const el = ref.current;
      if (!el) return;
      el.style.transform = `translate(-50%, ${d ? d - 48 : -60}px)`;
      el.style.opacity = d ? 1 : 0;
      el.style.setProperty('--turn', `${d * 3}deg`);
      el.dataset.ready = String(d >= FAR);
    };
    const start = (e) => { y = window.scrollY <= 0 && e.touches.length === 1 && !e.target.closest('dialog, aside, .leaflet-container, input:focus, textarea, select') ? e.touches[0].clientY : null; x = e.touches[0].clientX; };
    const move = (e) => {
      if (y === null) return;
      const d = e.touches[0].clientY - y;
      if (window.scrollY > 0 || d < 0 || (!pulled && Math.abs(e.touches[0].clientX - x) > d)) { y = null; if (pulled) show(0); return; }
      if (d > 10) show(Math.min(96, (d - 10) * 0.5));
    };
    const end = () => { const go = pulled >= FAR; y = null; if (pulled) show(0); if (go) again.current(); };
    const root = document.documentElement;
    root.classList.add('own-pull');
    window.addEventListener('touchstart', start, { passive: true }); window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    return () => {
      root.classList.remove('own-pull');
      window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', end); window.removeEventListener('touchcancel', end);
    };
  }, [on]);
  return on ? <span ref={ref} aria-hidden="true" className="pull"><RefreshCw className="h-5 w-5" /></span> : null;
}
