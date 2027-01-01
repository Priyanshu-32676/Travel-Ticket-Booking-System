import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import EmptyArt from '../../components/art/EmptyArt';
import ErrorState from '../../components/common/ErrorState';
import TripCard, { TripsLoading } from '../../components/trips/TripCard';
import { useLoad } from '../../components/ridemate/ui';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { TRIP_GROUPS, TRIP_KINDS, filterTrips, getMyTrips, groupOf } from '../../services/tripService';

const PAGE = 10;
const known = (list, value) => (list.some(([id]) => id === value) ? value : null);
const NONE = {
  upcoming: ['train', 'No journey ahead yet', 'Your next ticket or shared ride shows up here.'],
  active: ['car', 'Nothing waits for you', 'Requests, open payments and rides on the road show up here.'],
  completed: ['bike', 'No finished journeys yet', 'After a trip you find its ticket and receipt here.'],
  cancelled: ['train', 'Nothing was cancelled', 'Cancelled trips and their refunds show up here.'],
};

function Nothing({ group, kind }) {
  const [art, title, text] = NONE[group];
  const [to, label] = kind === 'Offered' ? ['/customer/ridemate/offer', 'Offer a ride'] : kind === 'RideMate' ? ['/customer/ridemate/find', 'Find a ride'] : ['/customer/bookings/new', 'Book a ticket'];
  return (
    <div className="step-in flex flex-col items-center px-6 py-10 text-center">
      <EmptyArt type={art} />
      <h2 className="mt-5 text-lg font-bold text-ink">{title}</h2><p className="mt-1 max-w-xs text-slate-600">{text}</p>
      {['upcoming', 'active'].includes(group) ? <Link to={to} className="btn-primary mt-5">{label}</Link> : null}
    </div>
  );
}

export default function MyBookingsPage() {
  useDocumentTitle('My trips');
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(null); // null: the field is closed
  const [shown, setShown] = useState(PAGE);
  const { settings } = useAgencySettings();
  const { loading, data, error, reload } = useLoad(getMyTrips);
  const trips = data?.trips ?? [];
  const kind = known(TRIP_KINDS, params.get('service')) ?? 'all';
  const words = search?.trim() ?? '';
  const count = (g) => filterTrips(trips, { kind, group: g }).length;
  // Opens where something is going on: a ride on the road or an answer that is waited for, then the next journey.
  const own = trips.filter((t) => kind === 'all' || t.kind === kind);
  const first = own.some((t) => t.live || t.need) ? 'active' : own.some((t) => groupOf(t) === 'upcoming') ? 'upcoming' : own.some((t) => groupOf(t) === 'active') ? 'active' : 'upcoming';
  const group = known(TRIP_GROUPS, params.get('show')) ?? first;
  const list = filterTrips(trips, { kind, group: words ? 'all' : group, search: words });
  const kinds = TRIP_KINDS.filter(([id]) => id === 'all' || id === kind || trips.some((t) => t.kind === id));
  function pick(key, value) {
    setShown(PAGE);
    setParams((old) => { const next = new URLSearchParams(old); if (value === 'all') next.delete(key); else next.set(key, value); return next; }, { replace: true });
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex items-center gap-2">
        <h1 className="page-title">My trips</h1>
        {search === null ? (
          <>
            {kinds.length > 2 ? (
              <div role="group" aria-label="Kind of trip" className="rm-scroll fade-end -ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5 pl-4 md:ml-4 md:pl-0">
                {kinds.map(([id, name]) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => pick('service', id)} className="chip">{name}</button>)}
              </div>
            ) : <span className="flex-1" />}
            <button type="button" onClick={() => setSearch('')} aria-label="Search your trips" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-ink"><Search className="h-5 w-5" aria-hidden="true" /></button>
          </>
        ) : (
          <label className="relative block flex-1"><span className="sr-only">Search by reference, PNR or place</span><Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-500" aria-hidden="true" />
            <input type="search" autoFocus value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} placeholder="Reference, PNR or place" className="field-input min-h-[48px] !pl-11 !pr-12" />
            <button type="button" aria-label="Close search" onClick={() => setSearch(null)} className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-full text-slate-600"><X className="h-5 w-5" aria-hidden="true" /></button></label>
        )}
      </header>
      {words ? null : (
        <div role="group" aria-label="Show" className="rm-segments" style={{ '--n': TRIP_GROUPS.length, '--at': TRIP_GROUPS.findIndex(([id]) => id === group) }}>
          {TRIP_GROUPS.map(([id, name]) => <button key={id} type="button" aria-pressed={group === id} onClick={() => pick('show', id)} className="!px-1 max-[359px]:!text-[12px] max-sm:!text-[13px]"><span>{name}{id === 'active' && count(id) ? <span className="ml-1 rounded-full bg-action-700 px-1.5 py-0.5 text-[10px] font-bold text-white">{count(id)}</span> : null}</span></button>)}
        </div>
      )}
      {loading && !data ? <TripsLoading n={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {data?.ridesMissing ? <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Your RideMate rides could not be loaded. Tickets are complete.</p> : null}
          {list.length ? (
            <>
              <p role="status" className="sr-only">{list.length} trips</p>
              <ul key={`${group}${kind}`} className="trip-line step-in">{list.slice(0, shown).map((t) => <li key={`${t.kind}${t.id}`} className="min-w-0"><TripCard trip={t} settings={settings} /></li>)}</ul>
              {list.length > shown ? <div className="text-center"><button type="button" onClick={() => setShown((n) => n + PAGE)} className="btn-secondary min-h-[44px]">Show more ({list.length - shown})</button></div> : null}
            </>
          ) : words ? (
            <div className="px-6 py-12 text-center"><h2 className="text-lg font-bold text-ink">No trip matches</h2><p className="mt-1 text-slate-600">Try another place, reference or PNR.</p><button type="button" className="btn-secondary mt-5" onClick={() => { setSearch(null); setParams({}, { replace: true }); }}>Show all trips</button></div>
          ) : <Nothing group={group} kind={kind} />}
        </>
      )}
    </div>
  );
}
