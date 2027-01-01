import { Suspense, lazy, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpDown, ChevronDown, List, Map as MapIcon, Pencil, SlidersHorizontal } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import Scene from '../../components/look/Scene';
import PopularRoutes from '../../components/ridemate/PopularRoutes';
import RideCard from '../../components/ridemate/RideCard';
import RideClosed from '../../components/ridemate/RideClosed';
import RideConsole, { DayStrip } from '../../components/ridemate/RideConsole';
import RideSavedRoutes from '../../components/ridemate/RideSavedRoutes';
import { searchProblem } from '../../components/ridemate/RideSearchForm';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Card, CheckRow, Empty, Failed, Sheet, Skeleton } from '../../components/ridemate/ui';
import { getRideContributions, rideCostPaise } from '../../services/ridePaymentService';
import { getMatchingRides, getPopularRideRoutes } from '../../services/rideService';
import { explainMatch, meetingAdvice } from '../../utils/rideFormat';
import { istIso } from '../../utils/rideOffer';
import { NO_FILTERS, SORTS, TIME_FILTERS, VEHICLE_FILTERS, addRecentSearch, countFilters, describeSearch, filterRides, sortRides, startingSearch } from '../../utils/rideSearch';

const RideMap = lazy(() => import('../../components/ridemate/RideMap'));
const PAGE_SIZE = 20;
const options = (map) => Object.entries(map).map(([v, l]) => <option key={v} value={v}>{l}</option>);
// Coming back from a ride shows the same results again, without a new search.
let last = null;

function Filters({ value, onChange }) {
  const id = useId();
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  const group = (k, label, list) => (
    <fieldset><legend className="text-sm font-bold text-ink">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">{list.map(([v, t]) => <label key={v} className="pick-chip !min-h-[40px] !px-3.5"><input type="radio" name={`${id}-${k}`} checked={value[k] === v} onChange={() => set(k)(v)} className="sr-only" />{t}</label>)}</div>
    </fieldset>
  );
  return (
    <div className="space-y-5">
      {group('vehicle', 'Vehicle Type', Object.entries(VEHICLE_FILTERS))}
      {group('time', 'Departure', Object.entries(TIME_FILTERS))}
      {group('walk', 'Distance to pickup', [500, 1000, 2000, 5000, 10000, 20000].map((m) => [m, m < 1000 ? `${m} m` : `${m / 1000} km`]))}
      {group('rating', 'Driver rating', [[0, 'Any, also new'], [4, '4 or higher'], [4.5, '4.5 or higher']])}
      {group('luggage', 'Luggage space', [['none', 'Any'], ['small', 'Small backpack'], ['medium', 'Cabin bag'], ['large', 'Large bag']])}
      <div className="grid gap-2">
        <CheckRow checked={value.free} onChange={set('free')} label="Free rides only" />
        <CheckRow checked={value.instant} onChange={set('instant')} label="Confirmed at once" />
        <CheckRow checked={value.ac} onChange={set('ac')} label="AC" />
        <CheckRow checked={value.helmet} onChange={set('helmet')} label="Helmet provided on bikes" />
      </div>
      <p className="text-sm text-slate-600">A person has read the ID, licence, registration and insurance document of every driver here. That is no guarantee. Compare the number plate before you get in.</p>
    </div>
  );
}

export default function RideMateFindPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const userId = useContext(AuthContext)?.user?.id;
  const { flags } = useRide();
  const back = last?.user === userId && last?.key === location.key && location.key !== 'default' ? last : null;
  const [search, setSearch] = useState(() => back?.search ?? startingSearch(location.state ?? {}));
  const [filters, setFilters] = useState(back?.filters ?? { ...NO_FILTERS, vehicle: location.state?.vehicle ?? 'any' });
  const [sort, setSort] = useState(back?.sort ?? 'best');
  const [result, setResult] = useState(back?.result ?? { state: 'idle', rides: [], more: false, error: '' });
  const [problem, setProblem] = useState('');
  const [editing, setEditing] = useState(!back);
  const [map, setMap] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [routes, setRoutes] = useState([]);
  const turn = useRef(0);

  async function run(more = false, form = search) {
    const wrong = searchProblem(form);
    setProblem(wrong);
    if (wrong) return;
    const mine = ++turn.current;
    if (more) setLoadingMore(true);
    else { setResult({ state: 'loading', rides: [], more: false, error: '' }); setEditing(false); addRecentSearch(userId, form); }
    const { data, error } = await getMatchingRides({
      pickupLat: form.pickup.latitude, pickupLon: form.pickup.longitude, destLat: form.destination.latitude, destLon: form.destination.longitude,
      desiredDepartureAt: istIso(form.journeyDate, form.preferredTime), requiredSeats: form.requiredSeats, radiusMeters: 20000, offset: more ? result.rides.length : 0,
    });
    const shares = error ? {} : await getRideContributions(data.map((r) => r.ride_id));
    if (mine !== turn.current) return;
    setLoadingMore(false);
    if (error) { setResult({ ...result, state: 'failed', error }); return; }
    const found = data.map((r) => ({ ...r, cost: shares?.[r.ride_id], cost_paise: rideCostPaise(shares?.[r.ride_id]) }));
    setResult({ state: 'done', rides: more ? [...result.rides, ...found] : found, more: data.length === PAGE_SIZE, error: '' });
  }
  useEffect(() => { if (!back && location.state?.pickup?.latitude && location.state?.destination?.latitude) run(); return () => { turn.current += 1; }; }, []);
  useEffect(() => { let live = true; getPopularRideRoutes().then((r) => { if (live) setRoutes(r); }).catch(() => {}); return () => { live = false; }; }, []);
  useEffect(() => { if (result.state === 'done') last = { user: userId, key: location.key, search, filters, sort, result }; });

  const rides = useMemo(() => sortRides(filterRides(result.rides, filters, search.requiredSeats), sort), [result.rides, filters, search.requiredSeats, sort]);
  const active = countFilters(filters);
  const request = () => navigate('/customer/ridemate/request', { state: search });
  if (flags && !flags.public_rides_enabled) return <RideClosed paused={flags.maintenance_mode ? 'maintenance' : ''} />;

  const mapPanel = (
    <Suspense fallback={<Skeleton n={1} className="h-80" />}>
      <RideMap label="Rides on the map" className="h-[60dvh] xl:h-[32rem]"
        markers={[{ ...search.pickup, kind: 'pickup', label: 'Your pickup' }, { ...search.destination, kind: 'destination', label: 'Your destination' }]}
        vehicles={rides.map((r) => ({ id: r.ride_id, type: r.vehicle_type, latitude: r.pickup_lat, longitude: r.pickup_lon, label: `${r.driver_name}: ${r.pickup_name} to ${r.destination_name}`, active: r.ride_id === selected, onSelect: () => setSelected(r.ride_id) }))}
        footer={<p className="border-t border-slate-200 px-4 py-2 text-sm text-slate-600">Vehicles are shown at the area where the ride starts, to about 1 km. This is not their live position.</p>} />
    </Suspense>
  );
  const chosen = rides.find((r) => r.ride_id === selected);
  const card = (r) => (
    <li key={r.ride_id} className="v-ride-item">
      <RideCard ride={r} state={{ pickup: search.pickup, destination: search.destination, requiredSeats: search.requiredSeats }} selected={r.ride_id === selected} onSelect={() => setSelected(r.ride_id)} />
      {explainMatch(r) || meetingAdvice(r) ? <div className="v-why">{explainMatch(r) ? <p>{explainMatch(r)}</p> : null}{meetingAdvice(r) ? <details><summary>Where you meet<ChevronDown className="h-4 w-4" aria-hidden="true" /></summary><p>{meetingAdvice(r)}</p></details> : null}</div> : null}
    </li>
  );

  return (
    <>
      <Scene master compact><div className="v-hello"><h1 className="v-h1 is-page">Find a ride</h1><p className="v-hi v-wide-only">Search for members already driving your way.</p></div></Scene>
      {editing ? (
        <div className="v-find">
          <div className="mb-3 empty:hidden"><RideSavedRoutes signedIn={Boolean(userId)} onPick={(r) => { const next = { ...search, pickup: r.from, destination: r.to }; setSearch(next); run(false, next); }} /></div>
          <RideConsole days value={search} onChange={setSearch} onSubmit={() => run()} error={problem} vehicle={filters.vehicle} onVehicle={(vehicle) => setFilters({ ...filters, vehicle })} start={Boolean(location.state?.destination || location.state?.pickup)} />
        </div>
      ) : (
        <div className="v-found">
          <button type="button" onClick={() => setEditing(true)} className="v-trip press">
            <span className="v-legs min-w-0 flex-1"><span className="truncate">{search.pickup?.displayName}</span><span className="sr-only"> to </span><span className="truncate">{search.destination?.displayName}</span></span>
            <span className="sr-only">{describeSearch(search)}</span><span className="v-trip-edit"><Pencil className="h-4 w-4" aria-hidden="true" />Change</span>
          </button>
          <DayStrip value={search.journeyDate} onChange={(journeyDate) => { const next = { ...search, journeyDate }; setSearch(next); run(false, next); }} />
        </div>
      )}

      {result.state === 'idle' ? <PopularRoutes routes={routes} onPick={(places) => { const next = { ...search, ...places }; setSearch(next); run(false, next); }} /> : null}
      {result.state === 'loading' ? <><p role="status" className="mb-2 font-semibold text-ink">Looking for rides on your way…</p><div className="rm-searching mb-4" aria-hidden="true" /></> : null}
      {result.state === 'loading' ? <Skeleton n={3} className="h-44" /> : null}
      {result.state === 'failed' ? <Failed message={result.error} onRetry={() => run()} /> : null}
      {result.state === 'done' ? (
        <div className={`grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)] ${map ? 'xl:grid-cols-[260px_minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
          <aside aria-label="Filters" className="hidden lg:sticky lg:top-24 lg:block"><Card title="Filters" action={active ? <button type="button" onClick={() => setFilters(NO_FILTERS)} className="rm-link text-sm">Clear all</button> : null}><Filters value={filters} onChange={setFilters} /></Card></aside>
          <div className="min-w-0">
            <div className="v-tools">
              <p role="status" className="v-h2 mr-auto max-sm:w-full">{rides.length} {rides.length === 1 ? 'ride' : 'rides'}{result.rides.length > rides.length ? <span className="font-normal text-slate-600"> of {result.rides.length}</span> : null}</p>
              <button type="button" onClick={() => setSheet(true)} className="rm-chip lg:hidden"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filters{active ? ` (${active})` : ''}</button>
              <label className="rm-chip cursor-pointer !pr-1"><ArrowUpDown className="h-4 w-4" aria-hidden="true" /><span className="sr-only">Sort by</span><select value={sort} onChange={(e) => setSort(e.target.value)} className="min-h-[36px] cursor-pointer bg-transparent pr-1 focus:outline-none">{options(SORTS)}</select></label>
              <button type="button" onClick={() => setMap((m) => !m)} className="rm-chip">{map ? <><List className="h-4 w-4" aria-hidden="true" />List</> : <><MapIcon className="h-4 w-4" aria-hidden="true" />Map</>}</button>
            </div>
            {map ? <div className="space-y-3 xl:hidden">{mapPanel}{chosen ? <ul>{card(chosen)}</ul> : rides.length ? <p className="text-center text-sm text-slate-600">Tap a vehicle to see the ride.</p> : null}</div> : null}
            <div className={map ? 'max-xl:hidden' : ''}>
              {rides.length ? <ul className="space-y-4">{rides.map(card)}</ul> : (
                <Empty art="bike" title={result.rides.length ? 'No ride fits these filters' : 'No matching rides found yet.'} text={result.rides.length ? 'Clear the filters to see every ride on this route.' : 'Save a request. Drivers going your way can then invite you.'}
                  action={<>{result.rides.length ? <Button variant="dark" onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button> : null}<Button variant={result.rides.length ? 'secondary' : 'primary'} onClick={request}>Request a Ride</Button></>} />
              )}
              {result.more ? <Button variant="secondary" busy={loadingMore} className="mt-4 w-full" onClick={() => run(true)}>Show more rides</Button> : null}
              {rides.length ? <p className="mt-6 text-center text-sm text-slate-600">None of these? <button type="button" onClick={request} className="rm-link">Ask drivers for a ride</button></p> : null}
            </div>
          </div>
          {map ? <div className="hidden xl:sticky xl:top-24 xl:block">{mapPanel}</div> : null}
        </div>
      ) : null}
      <Sheet open={sheet} title="Filters" onClose={() => setSheet(false)} footer={<><Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>Clear all</Button><Button className="flex-1" onClick={() => setSheet(false)}>Show {rides.length} {rides.length === 1 ? 'ride' : 'rides'}</Button></>}><Filters value={filters} onChange={setFilters} /></Sheet>
    </>
  );
}
