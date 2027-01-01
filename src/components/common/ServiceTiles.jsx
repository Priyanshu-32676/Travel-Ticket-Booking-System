import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import Vehicle from '../art/Vehicles';
import Reveal from './Reveal';

// Comes after the name for a screen reader, stands in the corner for the eye.
const Soon = () => <span className="absolute right-4 top-4 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Coming soon</span>;

// Small tiles for the dashboard.
export function ServiceTiles() {
  const { settings } = useAgencySettings();
  const list = travelServices(settings?.busEnabled, settings?.site);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {list.map((s, i) => (
        <li key={s.id} className={`enter ${i === list.length - 1 && list.length % 2 ? 'max-sm:col-span-2' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
          <Link to={s.to} state={s.state} className="card-surface card-lift service relative flex h-full flex-col justify-between gap-3 overflow-hidden p-4">
            <span className="tile-art"><Vehicle type={s.id} className={`go-${s.id}`} /></span>
            <span><span className="block font-display text-base font-semibold text-ink">{s.name}</span><span className="mt-0.5 block text-sm text-slate-600">{s.action}</span></span>
            {s.soon ? <Soon /> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Large cards for the home page: two wide ones, the rest below. ticketsOnly: the home page shows the shared rides in a part of their own.
export function ServiceCards({ ticketsOnly = false }) {
  const { settings } = useAgencySettings();
  const list = travelServices(settings?.busEnabled, settings?.site);
  if (ticketsOnly) return (
    <ul className="grid gap-5 md:grid-cols-3">
      {list.filter((s) => s.id !== 'bike' && s.id !== 'car').map((s, i) => (
        <Reveal as="li" key={s.id} order={i}>
          <Link to={s.to} state={s.state} className="card-lift service group ticket-card relative flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-card sm:p-7">
            <span className="ticket-art"><Vehicle type={s.id} className={`go-${s.id} w-full max-h-full`} /></span>
            <span className="block md:mt-5 font-display text-2xl font-bold text-ink">{s.title}</span>
            <span className="mt-2 block leading-relaxed text-slate-600">{s.text}</span>
            <span className="mt-auto flex items-center gap-1.5 pt-5 font-semibold text-action-700">{s.action}<ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" /></span>
            {s.soon ? <Soon /> : null}
          </Link>
        </Reveal>
      ))}
    </ul>
  );
  return (
    <ul className="grid gap-5 md:grid-cols-6">
      {list.map((s, i) => (
        <Reveal as="li" key={s.id} order={i < 2 ? i : i - 2} className={i < 2 || list.length < 4 ? 'md:col-span-3' : 'md:col-span-2'}>
          <Link to={s.to} state={s.state} className={`card-lift service group relative flex h-full flex-col overflow-hidden rounded-3xl p-6 sm:p-7 ${i === 0 ? 'service-ink on-dark text-white' : i === 1 ? 'service-glow' : 'border border-slate-200 bg-white shadow-card'}`}>
            <span className={i === 1 ? 'icon-tile bg-white/60 text-ink' : i === 0 ? 'icon-tile bg-white/10' : 'icon-tile'}><s.icon className={`h-6 w-6 go-${s.id}`} aria-hidden="true" /></span>
            <span className={`mt-8 block font-display font-bold ${i < 2 ? 'text-3xl' : 'text-2xl text-ink'}`}>{s.title}</span>
            <span className={`mt-2 block leading-relaxed ${i === 0 ? 'text-slate-300' : i === 1 ? 'text-ink' : 'text-slate-600'}`}>{s.text}</span>
            <span className={`mt-5 flex items-center gap-1.5 font-semibold ${i === 0 ? 'text-glow' : i === 1 ? 'text-ink' : 'text-action-700'}`}>{s.action}<ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" /></span>
            {s.soon ? <Soon /> : null}
          </Link>
        </Reveal>
      ))}
    </ul>
  );
}
