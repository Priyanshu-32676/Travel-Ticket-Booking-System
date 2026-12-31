import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Luggage, PlusCircle, Search } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import TripCard, { TripsLoading } from '../../components/trips/TripCard';
import { useLoad } from '../../components/ridemate/ui';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { TRIP_FILTERS, TRIP_KINDS, filterTrips, getMyTrips } from '../../services/tripService';

const PAGE = 10;
const known = (list, value) => (list.some(([id]) => id === value) ? value : 'all');

export default function MyBookingsPage() {
  useDocumentTitle('My trips');
  const [params, setParams] = useSearchParams();
  const kind = known(TRIP_KINDS, params.get('service')); const stage = known(TRIP_FILTERS, params.get('show'));
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const { settings } = useAgencySettings();
  const { loading, data, error, reload } = useLoad(getMyTrips);
  const trips = data?.trips ?? [];
  const list = useMemo(() => filterTrips(trips, { kind, stage, search }), [trips, kind, stage, search]);
  function pick(key, value) {
    setShown(PAGE);
    setParams((old) => { const next = new URLSearchParams(old); if (value === 'all') next.delete(key); else next.set(key, value); return next; }, { replace: true });
  }
  const chips = (label, items, value, key) => (
    <div role="group" aria-label={label} className="rm-scroll -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map(([id, name]) => {
        const n = key === 'show' ? filterTrips(trips, { kind, stage: id }).length : 0;
        return <button key={id} type="button" aria-pressed={value === id} onClick={() => pick(key, id)} className="chip">{name}{key === 'show' && id !== 'all' && n ? <span className="chip-count">{n}</span> : null}</button>;
      })}
    </div>
  );
  return (
    <div className="animate-page-fade space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-ink">My trips</h1>
        <Link to="/customer/bookings/new" className="btn-primary"><PlusCircle className="h-4 w-4" aria-hidden="true" />New booking</Link>
      </header>
      <div className="space-y-3">
        {chips('Service', TRIP_KINDS, kind, 'service')}
        {chips('Show', TRIP_FILTERS, stage, 'show')}
        <label className="relative block max-w-md"><span className="sr-only">Search by reference, PNR or place</span><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} placeholder="Reference, PNR or place" className="field-input min-h-[44px] pl-9" /></label>
      </div>
      {loading && !data ? <TripsLoading n={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {data?.ridesMissing ? <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Your RideMate rides could not be loaded. Tickets are complete.</p> : null}
          {list.length ? (
            <>
              <p role="status" className="sr-only">{list.length} trips</p>
              <ul className="grid gap-4 xl:grid-cols-2">{list.slice(0, shown).map((t) => <li key={`${t.kind}${t.id}`} className="min-w-0"><TripCard trip={t} settings={settings} /></li>)}</ul>
              {list.length > shown ? <div className="text-center"><button type="button" onClick={() => setShown((n) => n + PAGE)} className="btn-secondary min-h-[44px]">Show more ({list.length - shown})</button></div> : null}
            </>
          ) : trips.length ? <EmptyState icon={Search} title="No trip matches" description="Choose another filter or search for something else." action={<button type="button" className="btn-secondary" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Show all trips</button>} />
            : <EmptyState icon={Luggage} title="Your first trip starts here" description="Send a request for a train or flight. You get a price first and pay only if you accept it." action={<Link to="/customer/bookings/new" className="btn-primary">Request a ticket</Link>} />}
        </>
      )}
    </div>
  );
}
