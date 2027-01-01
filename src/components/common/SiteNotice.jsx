import { useContext, useState } from 'react';
import { Megaphone, Wrench, X } from 'lucide-react';
import { AgencyContext } from '../../context/AgencyContext';

const KEY = 'site-notice-closed';
const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
// A short message from Admin > Website. It lies over the page at the bottom, so nothing jumps when it arrives. high: above a second bar with the next step.
export default function SiteNotice({ low = false, high = false }) {
  const settings = useContext(AgencyContext)?.settings;
  const [closed, setClosed] = useState(read);
  const { maintenance, announcement } = settings?.site ?? {};
  const text = maintenance || announcement;
  if (!text || closed === text) return null;
  const Icon = maintenance ? Wrench : Megaphone;
  function close() { setClosed(text); try { sessionStorage.setItem(KEY, text); } catch { /* It comes back on the next page load. */ } }
  return (
    <div role="status" className={`fixed inset-x-3 z-30 mx-auto flex max-w-xl items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-lift motion-enter ${low ? 'notice-low bottom-3' : high ? 'bottom-[calc(env(safe-area-inset-bottom)+var(--badge,0px)+9.5rem)] lg:bottom-4' : 'bottom-[calc(env(safe-area-inset-bottom)+var(--badge,0px)+5rem)] lg:bottom-4'} ${maintenance ? 'bg-amber-100 text-amber-950' : 'on-dark bg-ink text-white'}`}>
      <Icon className={`h-5 w-5 shrink-0 ${maintenance ? '' : 'text-glow'}`} aria-hidden="true" /><p className="min-w-0 flex-1">{text}</p>
      <button type="button" onClick={close} aria-label="Close message" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/10"><X className="h-4 w-4" /></button>
    </div>
  );
}
