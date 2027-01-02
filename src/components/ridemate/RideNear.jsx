import { useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { Button, Skeleton } from './ui';

const RADII = [2, 5, 10, 25];

// A list around the place where the person stands now. The position is read once, on a tap, and only sent with the search.
export default function RideNear({ id, title, what, none, button, fetcher, children, after = null, className = 'grid grid-cols-1 gap-4 xl:grid-cols-2' }) {
  const [km, setKm] = useState(10);
  const [state, setState] = useState({ step: 'ask', items: [], error: '', at: null });

  async function search(at, radius) {
    setState({ step: 'loading', items: [], error: '', at });
    const { data, error } = await fetcher(at.latitude, at.longitude, radius * 1000);
    setState({ step: error ? 'ask' : 'done', items: data, error: error || '', at });
  }
  function find() {
    const fail = (error) => setState({ step: 'ask', items: [], error, at: null });
    if (!navigator.geolocation) { fail('This device does not share its location.'); return; }
    setState({ step: 'loading', items: [], error: '', at: null });
    navigator.geolocation.getCurrentPosition(({ coords }) => search({ latitude: coords.latitude, longitude: coords.longitude }, km), () => fail('We could not read your location. Allow it in your browser, or search by address.'), { timeout: 15000, maximumAge: 300000 });
  }
  const radius = <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink">Within<select value={km} onChange={(e) => { const next = Number(e.target.value); setKm(next); if (state.at) search(state.at, next); }} className="rm-input !w-auto !min-h-[40px] !py-1.5 text-sm">{RADII.map((n) => <option key={n} value={n}>{n} km</option>)}</select></label>;
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 id={id} className="rm-h2">{title}</h2>{state.step === 'done' ? <div className="flex items-center gap-3">{radius}<button type="button" onClick={find} className="rm-link min-h-[40px] text-sm">Refresh</button></div> : null}</div>
      {state.step === 'loading' ? <Skeleton n={2} className="h-40" /> : state.step === 'done' ? (
        state.items.length ? <><ul className={className}>{state.items.map(children)}</ul>{after}</> : <p className="rm-card p-5 text-sm text-slate-700">{none} {km < 25 ? 'Try a wider circle.' : ''}</p>
      ) : (
        <div className="rm-card flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-slate-700"><p className="max-w-md">See {what} around you. Your position is used for this search and not saved.</p><div className="flex flex-wrap items-center gap-3">{radius}<Button variant="secondary" small icon={LocateFixed} onClick={find}>{button}</Button></div>{state.error ? <p role="alert" className="w-full text-rose-700">{state.error}</p> : null}</div>
      )}
    </section>
  );
}
