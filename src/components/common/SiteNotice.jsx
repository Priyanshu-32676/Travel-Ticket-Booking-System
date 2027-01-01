import { useContext, useEffect, useState } from 'react';
import { Megaphone, Wrench, X } from 'lucide-react';
import { AgencyContext } from '../../context/AgencyContext';

const KEY = 'site-notice-closed', SEEN = 'site-notice-seen';
const read = (key) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const keep = (key, text) => { try { sessionStorage.setItem(key, text); } catch { /* It comes back on the next page load. */ } };
const READING_MS = 9000;
// A short message from Admin > Website. On public pages it lies over the page at the bottom, so nothing jumps when it arrives.
// After time to read it, it draws back to a small button, so that it does not stay in front of the page. A maintenance message stays.
// inline: part of the page itself, on the home page behind the sign-in.
export default function SiteNotice({ low = false, inline = false }) {
  const settings = useContext(AgencyContext)?.settings;
  const [closed, setClosed] = useState(() => read(KEY));
  const [seen, setSeen] = useState(() => read(SEEN));
  const [again, setAgain] = useState(false);
  const { maintenance, announcement } = settings?.site ?? {};
  const text = maintenance || announcement;
  const small = !inline && !maintenance && Boolean(text) && seen === text && !again;
  useEffect(() => {
    if (inline || maintenance || !text || seen === text) return undefined;
    const timer = setTimeout(() => { setSeen(text); keep(SEEN, text); }, READING_MS);
    return () => clearTimeout(timer);
  }, [inline, maintenance, text, seen]);
  if (!text || closed === text) return null;
  const Icon = maintenance ? Wrench : Megaphone;
  const place = low ? 'notice-low bottom-3' : 'bottom-4';
  if (small) return <button type="button" onClick={() => setAgain(true)} aria-label="Show the message" title={text} className={`on-dark motion-enter press fixed left-3 z-30 grid h-11 w-11 place-items-center rounded-full bg-ink text-glow shadow-lift ${place}`}><Icon className="h-5 w-5" aria-hidden="true" /></button>;
  return (
    <div role="status" className={`${inline ? '' : `fixed inset-x-3 z-30 mx-auto max-w-xl shadow-lift motion-enter ${place}`} flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium ${maintenance ? 'bg-amber-100 text-amber-950' : inline ? 'bg-blue-50 text-blue-950' : 'on-dark bg-ink text-white'}`}>
      <Icon className={`h-5 w-5 shrink-0 ${maintenance || inline ? '' : 'text-glow'}`} aria-hidden="true" /><p className="min-w-0 flex-1">{text}</p>
      <button type="button" onClick={() => { setClosed(text); keep(KEY, text); }} aria-label="Close message" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/10"><X className="h-4 w-4" /></button>
    </div>
  );
}
