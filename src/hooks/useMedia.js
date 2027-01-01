import { useEffect, useState } from 'react';

// true while the media query fits. PHONE is the width where pages use full-screen sheets instead of fields with lists.
export const PHONE = '(max-width: 639px)';
export default function useMedia(query) {
  const [fits, setFits] = useState(() => window.matchMedia?.(query)?.matches ?? false);
  useEffect(() => {
    const q = window.matchMedia?.(query);
    if (!q?.addEventListener) return undefined;
    const look = () => setFits(q.matches);
    look();
    q.addEventListener('change', look);
    return () => q.removeEventListener('change', look);
  }, [query]);
  return fits;
}
