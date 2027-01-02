import { useEffect, useState } from 'react';
import { quickPlaces, searchPlaces } from '../utils/placeSearch';

// Suggestions for what is typed: the well-known places at once, all others a moment later.
export default function usePlaces(kind, text, on = true) {
  const typed = on ? text.trim() : '';
  const key = `${kind}|${typed}`;
  const [answer, setAnswer] = useState({ key: '', list: [] });
  useEffect(() => {
    if (!typed) return undefined;
    let here = true;
    const wait = setTimeout(async () => {
      const list = await searchPlaces(kind, typed).catch(() => quickPlaces(kind, typed));
      if (here) setAnswer({ key, list });
    }, kind === 'train' ? 220 : 0);
    return () => { here = false; clearTimeout(wait); };
  }, [key, kind, typed]);
  if (!typed) return { list: [], waiting: false };
  return answer.key === key ? { list: answer.list, waiting: false } : { list: quickPlaces(kind, typed), waiting: true };
}
