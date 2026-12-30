import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, RefreshCw, Search, TrainFront } from 'lucide-react';
import StationTimeline from './StationTimeline';
import { requestRailRadar } from '../../services/railRadarService';

const labels = {
  running: 'Running', on_time: 'On time', delayed: 'Delayed', yet_to_depart: 'Yet to depart',
  arrived: 'Arrived', cancelled: 'Cancelled', diverted: 'Diverted', rescheduled: 'Rescheduled',
};
export function statusLabel(status) {
  return labels[status] || (status ? String(status).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Status unavailable');
}
function indiaTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
}
function recentSearches() {
  try {
    const value = JSON.parse(localStorage.getItem('recent-train-searches') || '[]');
    return Array.isArray(value) ? value.filter(v => typeof v?.number === 'string' && typeof v?.name === 'string').slice(0, 5) : [];
  } catch { return []; }
}

const savedStatusKey = 'selected-live-train-status';
function savedStatus() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(savedStatusKey) || 'null');
    return /^\d{5,6}$/.test(saved?.search?.number || '') && saved?.data && typeof saved.data === 'object' ? saved : null;
  } catch { return null; }
}
function saveStatus(search, data, stale) {
  try { sessionStorage.setItem(savedStatusKey, JSON.stringify({ search, data, stale })); } catch { /* Storage is optional. */ }
}
function clearSavedStatus() {
  try { sessionStorage.removeItem(savedStatusKey); } catch { /* Storage is optional. */ }
}

export default function LiveTrainStatus({ publicAccess = false, bookedTrains = [], initialNumber = '', initialDate = '', showHeading = !publicAccess, onSearch, onResult }) {
  const [restored] = useState(() => {
    const saved = savedStatus();
    return saved && (!initialNumber || (saved.search.number === initialNumber && (saved.search.date || '') === initialDate)) ? saved : null;
  });
  const [query, setQuery] = useState(initialNumber || restored?.search.number || '');
  const [date, setDate] = useState(initialNumber ? initialDate : restored?.search.date || '');
  const [recent, setRecent] = useState(recentSearches);
  const [matches, setMatches] = useState(null);
  const [live, setLive] = useState(restored?.data || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(Boolean(restored));
  const sequence = useRef(0);
  const [lastSearch, setLastSearch] = useState(restored?.search || null);
  const [refreshError, setRefreshError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const refreshBusy = useRef(false);

  const track = useCallback(async (number, name = '', departureDate = '', keepPrevious = false) => {
    const id = ++sequence.current;
    onSearch?.(number);
    setQuery(String(number));
    setDate(departureDate);
    setLoading(true); setError(''); setMatches(null);
    if (!keepPrevious) { setLive(null); setStale(false); clearSavedStatus(); }
    const search = { number, name, date: departureDate };
    setLastSearch(search);
    setRefreshError('');
    const result = await requestRailRadar('live', { number, ...(departureDate ? { date: departureDate } : {}) }, publicAccess);
    if (id !== sequence.current) return;
    setLoading(false);
    if (result.error || !result.data) {
      const message = result.error || 'Live status is currently unavailable.';
      if (keepPrevious) setRefreshError(message); else setError(message);
      return;
    }
    setLive(result.data); setStale(Boolean(result.stale));
    saveStatus(search, result.data, Boolean(result.stale));
    onResult?.(result.data);
    const item = { number: String(result.data.trainNumber || number), name: String(result.data.trainName || name) };
    const updated = [item, ...recentSearches().filter(r => r.number !== item.number)].slice(0, 5);
    setRecent(updated);
    try { localStorage.setItem('recent-train-searches', JSON.stringify(updated)); } catch { /* Storage is optional. */ }
  }, [publicAccess, onSearch, onResult]);

  useEffect(() => {
    if (initialNumber) track(initialNumber, '', initialDate, Boolean(restored && restored.search.number === initialNumber && (restored.search.date || '') === initialDate));
    else if (restored) track(restored.search.number, restored.search.name, restored.search.date, true);
    return () => { sequence.current += 1; };
  }, [initialNumber, initialDate, restored, track]);

  const refresh = useCallback(async () => {
    if (!lastSearch || refreshBusy.current) return;
    const id = sequence.current;
    refreshBusy.current = true;
    setRefreshing(true);
    try {
      const result = await requestRailRadar('live', {
        number: lastSearch.number, ...(lastSearch.date ? { date: lastSearch.date } : {})
      }, publicAccess);
      if (id !== sequence.current) return;
      if (result.error || !result.data) {
        setRefreshError(result.error || 'Live update unavailable.');
      } else {
        setLive(result.data);
        saveStatus(lastSearch, result.data, Boolean(result.stale));
        onResult?.(result.data);
        setStale(Boolean(result.stale));
        setRefreshError('');
      }
    } catch {
      if (id === sequence.current) setRefreshError('Live update unavailable.');
    } finally {
      refreshBusy.current = false;
      setRefreshing(false);
    }
  }, [lastSearch, publicAccess, onResult]);

  const hasLiveSignal = Boolean(live?.isLive);
  useEffect(() => {
    if (!hasLiveSignal || stale || refreshError) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 120000);
    return () => window.clearInterval(timer);
  }, [hasLiveSignal, stale, refreshError, refresh]);

  async function findTrains(q) {
    if (!q) return;
    if (/^\d{5,6}$/.test(q)) { await track(q, '', date); return; }
    if (q.length < 2) { setError('Enter at least two characters to search by name.'); return; }
    const id = ++sequence.current;
    setLoading(true); setError(''); setLive(null); setMatches(null); clearSavedStatus();
    const result = await requestRailRadar('search', { query: q }, publicAccess);
    if (id !== sequence.current) return;
    setLoading(false);
    if (result.error) setError(result.error);
    else setMatches(Array.isArray(result.data) ? result.data : []);
  }

  function search(event) {
    event.preventDefault();
    return findTrains(query.trim());
  }

  const stops = useMemo(() => (Array.isArray(live?.route) ? live.route : [])
    .filter(s => s.isHalt || s.sequence === live?.currentLocation?.sequence), [live]);
  const next = stops.find(s => s.sequence === live?.nextHalt?.sequence);
  const scheduledNext = Date.parse(next?.scheduledArrival);
  const nextDelay = next?.delayArrival ?? live?.delayMinutes;
  const estimatedNext = Number.isFinite(scheduledNext) && Number.isFinite(nextDelay)
    ? new Date(scheduledNext + nextDelay * 60000).toISOString() : null;
  return <section className="card-surface space-y-4 p-4 sm:p-6" aria-label="Train search and status">
    {showHeading && <div className="flex items-start gap-3">
      <span className="rounded-md bg-brand-50 p-2 text-brand-800"><TrainFront className="h-5 w-5" aria-hidden="true" /></span>
      <div><h2 id={publicAccess ? 'public-live-title' : 'customer-live-title'} className="text-xl font-semibold text-slate-900">Live Train Status</h2>
        <p className="text-sm text-slate-600">Check the latest reported running information from RailRadar.</p></div>
    </div>}
    <form onSubmit={search} className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)_auto]">
      <label><span className="field-label">Train number or name</span><input className="field-input" value={query}
        maxLength={100} required placeholder="e.g. 12919 or Malwa" onChange={e => setQuery(e.target.value)} /></label>
      <label><span className="field-label">Source departure date (optional)</span><input className="field-input" type="date"
        value={date} onChange={e => setDate(e.target.value)} /></label>
      <button className="btn-primary" disabled={loading}><Search className="h-4 w-4" /> Check Live Status</button>
    </form>
    {bookedTrains.length > 0 && <div><p className="field-label">Your booked trains</p><div className="flex flex-wrap gap-2">
      {bookedTrains.map(t => <button key={t.id} type="button" className="btn-secondary" disabled={loading}
        onClick={() => {
          setDate('');
          const number = t.number.match(/\b\d{5,6}\b/)?.[0];
          if (number) track(number, '', '');
          else { setQuery(t.number); findTrains(t.number); }
        }}>{t.number} · {t.reference}</button>)}
    </div></div>}
    {!live && recent.length > 0 && <div><p className="field-label">Recent searches</p><div className="flex flex-wrap gap-2">
      {recent.map(t => <button key={t.number} type="button" className="rounded-md border border-slate-200 px-3 py-2 text-sm text-brand-800 hover:bg-slate-50"
        disabled={loading} onClick={() => { setDate(''); track(t.number, t.name, ''); }}>{t.number} {t.name}</button>)}
    </div></div>}
    {loading && <div role="status" className="space-y-2" aria-label="Loading train status">
      <div className="skeleton h-4 w-2/3 rounded" /><div className="skeleton h-4 w-1/2 rounded" />
    </div>}
    {error && <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
      <p>{error}</p>
      {lastSearch && <button type="button" className="mt-2 font-semibold underline" onClick={() => track(lastSearch.number, lastSearch.name, lastSearch.date)}>Try again</button>}
    </div>}
    {matches && <div className="space-y-2"><p className="text-sm text-slate-600">{matches.length ? 'Select a train to check its status.' : 'No matching trains found.'}</p>
      {matches.map(t => <button type="button" key={t.number} className="block w-full rounded-md border border-slate-200 p-3 text-left text-sm hover:bg-slate-50"
        onClick={() => track(t.number, t.name, date)}><strong>{t.number}</strong> · {t.name}</button>)}</div>}
    {live && <div className="space-y-4 border-t border-slate-200 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-slate-900">{live.trainNumber} · {live.trainName}</h3>
          <p className="mt-1 text-sm text-slate-700">{live.train?.source?.name || 'Source unavailable'} → {live.train?.destination?.name || 'Destination unavailable'}</p>
          {(live.startDate || lastSearch?.date) && <p className="mt-1 text-sm text-slate-600">Journey date: {live.startDate || lastSearch.date}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-3 py-1.5 text-sm font-semibold ${['cancelled', 'delayed'].includes(live.status) ? 'bg-red-50 text-red-800' : ['on_time', 'running', 'arrived'].includes(live.status) ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{statusLabel(live.status)}</span>
          <button type="button" className="btn-secondary" disabled={refreshing} onClick={refresh}><RefreshCw className="h-4 w-4" /> {refreshing ? 'Updating' : 'Refresh'}</button>
        </div>
      </div>
      {stale && <p role="status" className="text-sm text-amber-800">Showing an older cached update.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">
        <div>
          <p className="font-semibold">{live.currentLocation?.stationName || 'Location unavailable'}</p>
          <p className="text-xs text-slate-600">{live.nextHalt?.stationName ? 'Next stop · ' + live.nextHalt.stationName : 'Next stop unavailable'}
            {estimatedNext ? ' · ETA ' + indiaTime(estimatedNext) : ''}</p>
        </div>
        <div className="text-xs text-slate-600">
          <p>{live.isLive ? 'Live signal' : 'No live signal'} · {Number.isFinite(live.delayMinutes) ? live.delayMinutes + ' min delay' : 'Delay unavailable'}</p>
          <p className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {indiaTime(live.lastUpdatedAt)} IST</p>
        </div>
      </div>
      {refreshError && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{refreshError} Showing the last update. Use Refresh to retry.</p>}
      <StationTimeline stops={stops} currentSequence={live.currentLocation?.sequence} distanceKm={live.currentLocation?.distanceFromOriginKm} isLive={Boolean(live.isLive && !stale && !refreshError)} />
    </div>}
  </section>;
}
