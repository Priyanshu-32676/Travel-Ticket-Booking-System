import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calendar,
  Car,
  Clock,
  Filter,
  List,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import { getDevPreviewRides, isDevPreviewActive } from '../../services/rideDevPreview';
import { getRideContributions, rupees } from '../../services/ridePaymentService';
import { getMatchingRides } from '../../services/rideService';
import { explainMatch } from '../../utils/rideFormat';
import { getDefaultFutureIST, isSameLocation } from './RideMateOfferPage';

const VEHICLE_FILTERS = [
  { value: 'any', label: 'Any vehicle' },
  { value: 'motorcycle', label: 'Motorcycle' },
  { value: 'scooter', label: 'Scooter' },
  { value: 'electric_two_wheeler', label: 'Electric two-wheeler' },
  { value: 'car', label: 'Car (Sedan / Hatchback)' },
  { value: 'suv', label: 'SUV / MUV' },
];

const LUGGAGE_ORDER = ['none', 'small', 'medium', 'large'];
const PAGE_SIZE = 20;

const DEPARTURE_WINDOWS = [
  { value: 'any', label: 'Any time' },
  { value: 'early_morning', label: 'Early morning (04:00–08:00)' },
  { value: 'morning', label: 'Morning (08:00–12:00)' },
  { value: 'afternoon', label: 'Afternoon (12:00–17:00)' },
  { value: 'evening', label: 'Evening (17:00–21:00)' },
  { value: 'night', label: 'Night (21:00–04:00)' },
];

function getISTHour(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 12;
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(d);
  return Number(h) % 24;
}

function matchesDepartureWindow(iso, win) {
  if (win === 'any') return true;
  const h = getISTHour(iso);
  if (win === 'early_morning') return h >= 4 && h < 8;
  if (win === 'morning') return h >= 8 && h < 12;
  if (win === 'afternoon') return h >= 12 && h < 17;
  if (win === 'evening') return h >= 17 && h < 21;
  if (win === 'night') return h >= 21 || h < 4;
  return true;
}

function formatTimeIST(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(d);
  const timePart = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
  return `${datePart}, ${timePart} IST`;
}

function formatArrivalIST(iso, durationMinutes) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || !durationMinutes) return '—';
  const arr = new Date(d.getTime() + durationMinutes * 60 * 1000);
  const timePart = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(arr);
  return `${timePart} IST`;
}

export default function RideMateFindPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialState = location.state || {};
  const defaultIST = useMemo(() => getDefaultFutureIST(60), []);

  const [pickup, setPickup] = useState(initialState.pickup || null);
  const [destination, setDestination] = useState(initialState.destination || null);
  const [journeyDate, setJourneyDate] = useState(initialState.journeyDate || defaultIST.date);
  const [preferredTime, setPreferredTime] = useState(initialState.preferredTime || defaultIST.time);
  const [requiredSeats, setRequiredSeats] = useState(initialState.requiredSeats || 1);

  const [vehicleFilter, setVehicleFilter] = useState('any');
  const [departureWindow, setDepartureWindow] = useState('any');
  const [maxWalkMeters, setMaxWalkMeters] = useState(5000);
  const [hasMore, setHasMore] = useState(false);
  const [matchTypeFilter, setMatchTypeFilter] = useState('any');
  const [helmetFilter, setHelmetFilter] = useState(false);
  const [luggageFilter, setLuggageFilter] = useState('any');
  const [sortBy, setSortBy] = useState('best');

  const [viewMode, setViewMode] = useState('list');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedRideId, setSelectedRideId] = useState(null);

  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const abortRef = useRef(null);

  const hasSearchCriteria = Boolean(pickup?.latitude && destination?.latitude);

  const previewMode = isDevPreviewActive();

  async function runSearch(e, { more = false } = {}) {
    if (e) e.preventDefault();
    setSearchError('');
    setError('');

    if (!previewMode && (!pickup?.latitude || !destination?.latitude)) {
      setSearchError('Please select both pickup and destination locations.');
      return;
    }
    if (pickup && destination && isSameLocation(pickup, destination)) {
      setSearchError('Pickup and destination cannot be identical.');
      return;
    }
    if (journeyDate < defaultIST.date) {
      setSearchError('Journey date cannot be in the past.');
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setHasSearched(true);
    if (!more) setLoading(true);

    if (previewMode) {
      const sample = getDevPreviewRides().filter((r) => r.status === 'published' && r.remaining_seats > 0);
      setRides(sample);
      setLoading(false);
      return;
    }

    const desiredIso = new Date(`${journeyDate}T${preferredTime || '09:00'}:00+05:30`).toISOString();
    const { data, error: rpcErr } = await getMatchingRides({
      pickupLat: pickup.latitude,
      pickupLon: pickup.longitude,
      destLat: destination.latitude,
      destLon: destination.longitude,
      desiredDepartureAt: desiredIso,
      requiredSeats,
      radiusMeters: 20000,
      offset: more ? rides.length : 0,
    });
    const shares = await getRideContributions((data || []).map((r) => r.ride_id));
    if (ctrl.signal.aborted) return;
    setLoading(false);
    if (rpcErr) {
      setError(rpcErr);
      setRides([]);
    } else {
      const found = (data || []).map((r) => ({ ...r, share_paise: shares?.[r.ride_id] ?? 0 }));
      setRides(more ? [...rides, ...found] : found);
      setHasMore((data || []).length === PAGE_SIZE);
    }
  }

  useEffect(() => {
    if (previewMode) {
      setRides(getDevPreviewRides().filter((r) => r.status === 'published' && r.remaining_seats > 0));
      setHasSearched(true);
    } else if (initialState.pickup?.latitude && initialState.destination?.latitude) {
      runSearch();
    }
  }, []);

  const filteredRides = useMemo(() => {
    const list = rides.filter((r) => {
      if ((r.remaining_seats ?? 0) < requiredSeats) return false;
      if (vehicleFilter === 'car' && !['hatchback', 'sedan', 'car', 'electric_car', 'other_passenger_car'].includes(r.vehicle_type)) return false;
      if (vehicleFilter === 'suv' && !['suv', 'muv'].includes(r.vehicle_type)) return false;
      if (vehicleFilter === 'electric_two_wheeler' && !['electric_motorcycle', 'electric_scooter', 'electric_two_wheeler'].includes(r.vehicle_type)) return false;
      if (['motorcycle', 'scooter'].includes(vehicleFilter) && r.vehicle_type !== vehicleFilter) return false;
      if (!matchesDepartureWindow(r.departure_at, departureWindow)) return false;
      if (r.pickup_walk_meters != null && r.pickup_walk_meters > maxWalkMeters) return false;
      if (matchTypeFilter === 'exact' && r.match_label !== 'Exact Match') return false;
      if (matchTypeFilter === 'on_route' && r.match_label !== 'On Your Route') return false;
      if (matchTypeFilter === 'nearby' && r.match_label !== 'Nearby Pickup') return false;
      if (helmetFilter && !r.helmet_available) return false;
      if (luggageFilter !== 'any' && LUGGAGE_ORDER.indexOf(r.luggage_allowance) < LUGGAGE_ORDER.indexOf(luggageFilter)) return false;
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'earliest') {
      sorted.sort((a, b) => new Date(a.departure_at) - new Date(b.departure_at));
    } else if (sortBy === 'nearest') {
      sorted.sort((a, b) => (a.pickup_walk_meters ?? 9999) - (b.pickup_walk_meters ?? 9999));
    } else if (sortBy === 'seats') {
      sorted.sort((a, b) => (b.remaining_seats ?? 0) - (a.remaining_seats ?? 0));
    }
    return sorted;
  }, [rides, requiredSeats, vehicleFilter, departureWindow, maxWalkMeters, matchTypeFilter, helmetFilter, luggageFilter, sortBy]);

  function clearFilters() {
    setVehicleFilter('any');
    setDepartureWindow('any');
    setMaxWalkMeters(5000);
    setMatchTypeFilter('any');
    setHelmetFilter(false);
    setLuggageFilter('any');
    setSortBy('best');
  }

  function handleRequestRide() {
    navigate(previewMode ? '/customer/ridemate/request?preview=1' : '/customer/ridemate/request', {
      state: { pickup, destination, journeyDate, preferredTime, requiredSeats },
    });
  }

  const filterControls = (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold uppercase tracking-wide text-ink">Filters</span>
        <button type="button" onClick={clearFilters} className="font-bold text-action-700 hover:underline">Clear All</button>
      </div>
      <div>
        <label htmlFor="filter-vehicle" className="block font-semibold text-[#667085]">Vehicle Type</label>
        <select id="filter-vehicle" value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
          {VEHICLE_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="filter-departure" className="block font-semibold text-[#667085]">Departure Window</label>
        <select id="filter-departure" value={departureWindow} onChange={(e) => setDepartureWindow(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
          {DEPARTURE_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="filter-match" className="block font-semibold text-[#667085]">Route Match</label>
        <select id="filter-match" value={matchTypeFilter} onChange={(e) => setMatchTypeFilter(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
          <option value="any">All compatible matches</option>
          <option value="exact">Exact route</option>
          <option value="on_route">On-route pickup</option>
          <option value="nearby">Nearby pickup</option>
        </select>
      </div>
      <div>
        <label htmlFor="filter-walk" className="block font-semibold text-[#667085]">Max distance to pickup: {maxWalkMeters / 1000} km</label>
        <input id="filter-walk" type="range" min={500} max={20000} step={500} value={maxWalkMeters} onChange={(e) => setMaxWalkMeters(Number(e.target.value))} className="mt-1 w-full" />
      </div>
      <div>
        <label htmlFor="filter-luggage" className="block font-semibold text-[#667085]">Luggage Allowance</label>
        <select id="filter-luggage" value={luggageFilter} onChange={(e) => setLuggageFilter(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
          <option value="any">Any luggage</option>
          <option value="small">Small Backpack or more</option>
          <option value="medium">Cabin Bag or more</option>
          <option value="large">Large Bag</option>
        </select>
      </div>
      <label className="flex items-center gap-2 font-semibold text-[#101828]">
        <input type="checkbox" checked={helmetFilter} onChange={(e) => setHelmetFilter(e.target.checked)} />
        Spare helmet available
      </label>
    </div>
  );

  const selectedRide = filteredRides.find((r) => r.ride_id === selectedRideId) || filteredRides[0] || null;

  return (
    <RideMateLayout previewMode={previewMode}>
      <h1 className="section-heading mb-4">Find a Ride</h1>
      <form onSubmit={runSearch} className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <RideLocationSelector value={pickup} onChange={setPickup} placeholder="Pickup location" ariaLabel="Pickup location" iconColor="#FF6B2C" />
          </div>
          <div className="flex items-center justify-center lg:col-span-1">
            <button type="button" aria-label="Swap locations" onClick={() => { setPickup(destination); setDestination(pickup); }} className="rounded-xl border border-slate-200 p-2.5 text-ink hover:bg-slate-50">
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>
          <div className="lg:col-span-4">
            <RideLocationSelector value={destination} onChange={setDestination} placeholder="Destination location" ariaLabel="Destination location" iconColor="#12B76A" />
          </div>
          <div className="grid grid-cols-3 gap-2 lg:col-span-3">
            <input type="date" aria-label="Journey date" value={journeyDate} min={defaultIST.date} onChange={(e) => setJourneyDate(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs" />
            <input type="time" aria-label="Preferred time" value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs" />
            <input type="number" aria-label="Required seats" min={1} max={6} value={requiredSeats} onChange={(e) => setRequiredSeats(Math.max(1, Number(e.target.value)))} className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs" />
          </div>
        </div>
        {searchError ? <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{searchError}</div> : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-action-700 px-5 py-2.5 text-sm font-bold text-white">
            <Search className="h-4 w-4" /> Search Rides
          </button>
          <div className="flex items-center gap-2">
            <select aria-label="Sort rides" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold">
              <option value="best">Sort: Best match</option>
              <option value="earliest">Sort: Earliest departure</option>
              <option value="nearest">Sort: Nearest pickup</option>
              <option value="seats">Sort: Most seats</option>
            </select>
            <button type="button" onClick={() => setViewMode(viewMode === 'list' ? 'map' : 'list')} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-ink">
              {viewMode === 'list' ? <><MapIcon className="h-3.5 w-3.5" /> Map View</> : <><List className="h-3.5 w-3.5" /> List View</>}
            </button>
            <button type="button" onClick={() => setMobileFiltersOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-ink lg:hidden">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
            </button>
          </div>
        </div>
      </form>

      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3 lg:block lg:self-start">
          {filterControls}
        </aside>

        <div className="lg:col-span-9">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-36 animate-pulse rounded-3xl border border-slate-200 bg-white p-5" />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-center">
              <p className="text-sm font-bold text-rose-800">{error}</p>
              <button type="button" onClick={() => runSearch()} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-white">
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : viewMode === 'map' && selectedRide ? (
            <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <RideRouteMap
                pickup={{ latitude: selectedRide.pickup_lat, longitude: selectedRide.pickup_lon, displayName: selectedRide.pickup_name }}
                destination={{ latitude: selectedRide.dest_lat, longitude: selectedRide.dest_lon, displayName: selectedRide.destination_name }}
              />
              <div className="text-xs text-[#667085]">
                Showing privacy-safe route area for <strong className="text-[#101828]">{selectedRide.ride_reference}</strong> ({selectedRide.pickup_area || selectedRide.pickup_name} &rarr; {selectedRide.destination_area || selectedRide.destination_name}).
              </div>
            </div>
          ) : hasSearched && filteredRides.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <Filter className="mx-auto h-10 w-10 text-[#667085]" />
              <h2 className="mt-3 text-xl font-bold text-[#101828]">No matching rides found yet.</h2>
              <p className="mt-1 text-sm text-[#667085]">You can save your request and search again later. Drivers cannot see saved requests yet.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={handleRequestRide} className="rounded-xl bg-action-700 px-5 py-2.5 text-sm font-bold text-white">Request a Ride</button>
                <button type="button" onClick={clearFilters} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-[#101828]">Clear Filters</button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRides.map((r) => (
                <div
                  key={r.ride_id}
                  onClick={() => setSelectedRideId(r.ride_id)}
                  className={`rounded-3xl border bg-white p-5 shadow-sm transition ${selectedRideId === r.ride_id ? 'border-action-700' : 'border-slate-200'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-xs font-bold text-white">
                        {r.driver_initials || 'DR'}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#101828]">{r.driver_name || 'Verified Member'}</span>
                          {r.driver_verified ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700"><ShieldCheck className="h-3 w-3" /> Verified</span> : null}
                          {r.driver_rating ? <span className="text-xs font-semibold text-[#101828]">{r.driver_rating} ★ ({r.driver_review_count})</span> : null}
                          {r.instant_booking ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">Instant booking</span> : null}
                          {r.college_verified ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">{r.college_name || 'Campus Verified'}</span> : null}
                        </div>
                        <div className="text-[11px] font-mono text-[#667085]">{r.ride_reference}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasSearchCriteria && r.match_label ? (
                        <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-action-700">{r.match_label}</span>
                      ) : previewMode ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-[#667085]">Preview Ride</span>
                      ) : null}
                      {r.is_provisional ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">Provisional</span> : null}
                    </div>
                  </div>

                  {explainMatch(r) ? <p className="mt-3 text-xs text-[#475467]">{explainMatch(r)}</p> : null}
                  <div className="mt-4 grid gap-4 sm:grid-cols-12">
                    <div className="space-y-1.5 text-xs sm:col-span-6">
                      <div className="flex items-center gap-2 font-bold text-[#101828]">
                        <MapPin className="h-3.5 w-3.5 text-action-700" /> {r.pickup_name}
                      </div>
                      {r.stops?.length ? <div className="pl-5 text-[11px] text-[#667085]">Via: {r.stops.join(' • ')}</div> : null}
                      <div className="flex items-center gap-2 font-bold text-[#101828]">
                        <MapPin className="h-3.5 w-3.5 text-[#12B76A]" /> {r.destination_name}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs text-[#667085] sm:col-span-3">
                      <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> {formatTimeIST(r.departure_at)}</div>
                      <div className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Est. {formatArrivalIST(r.departure_at, r.duration_minutes)}</div>
                      <div className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {r.remaining_seats} seat{r.remaining_seats > 1 ? 's' : ''} left</div>
                      {r.share_paise ? <div className="font-bold text-[#101828]">Petrol share: up to {rupees(r.share_paise)} per seat</div> : null}
                    </div>

                    <div className="flex flex-col items-end justify-between sm:col-span-3">
                      <div className="flex items-center gap-2 text-right text-xs">
                        <div>
                          <div className="font-bold text-[#101828]">{r.manufacturer} {r.model}</div>
                          <div className="whitespace-nowrap font-mono text-[11px] text-[#667085]">{r.masked_registration}</div>
                        </div>
                        <VehicleCardArtwork type={r.vehicle_type} />
                      </div>
                      <Link
                        to={previewMode ? `/customer/ridemate/rides/${r.ride_id}?preview=1` : `/customer/ridemate/rides/${r.ride_id}`}
                        state={{ pickup, destination, requiredSeats }}
                        className="mt-2 inline-flex items-center gap-1 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-white"
                      >
                        <Car className="h-3.5 w-3.5" /> View Details
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
              {hasMore ? <button type="button" onClick={() => runSearch(null, { more: true })} className="btn-secondary w-full justify-center">Show more rides</button> : null}
            </div>
          )}
        </div>
      </div>

      {mobileFiltersOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden">
          <div className="w-full rounded-t-3xl bg-white p-6">
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters"><X className="h-5 w-5" /></button>
            </div>
            {filterControls}
          </div>
        </div>
      ) : null}
    </RideMateLayout>
  );
}
