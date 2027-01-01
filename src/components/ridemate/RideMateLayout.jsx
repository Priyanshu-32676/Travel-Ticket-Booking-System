import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getRideCounts, getRideFlags } from '../../services/rideBookingService';
import { rememberInvite } from '../../services/rideNoticeService';
import { RideContext } from './rideContext';
import { keepSharing, useLiveSharing } from '../../services/liveSharing';
import PublicHeader from '../layout/PublicHeader';
import PullRefresh from '../layout/PullRefresh';
import { useShell } from '../layout/shell';
import { AskHost, Skeleton } from './ui';

const P = '/customer/ridemate';
// What one does in RideMate, for a passenger and for a driver. On a wide screen it is the second row of the header.
const NAV = {
  passenger: [
    { to: P, end: true, label: 'Overview' }, { to: `${P}/find`, label: 'Find a ride', ride: true }, { to: `${P}/request`, label: 'Request a ride', ride: true }, { to: `${P}/rides`, end: true, label: 'My rides', ride: true }, { to: `${P}/messages`, label: 'Messages', count: 'messages', ride: true },
  ],
  driver: [
    { to: `${P}/drive`, label: 'Overview' }, { to: `${P}/offer`, label: 'Offer a ride', ride: true }, { to: `${P}/rides`, end: true, label: 'My rides', count: 'booking_requests', ride: true }, { to: `${P}/vehicles`, label: 'Vehicles' }, { to: `${P}/messages`, label: 'Messages', count: 'messages', ride: true },
  ],
};
// Lists that a pull from the top loads again. Not the pages with a form or a map.
const LISTS = /^\/customer\/ridemate\/(drive|rides|messages|payments|notifications|vehicles)\/?$/;
const ROLE_KEY = 'ridemate_role';
const OPEN_KEY = 'ridemate_open'; // the last known answer, so the page does not jump while asking again
const roleFor = (path) => (/ridemate\/(drive|offer|vehicles)/.test(path) ? 'driver' : /ridemate(\/(find|request))?\/?$/.test(path) && path.startsWith(P) ? 'passenger' : null);

function Count({ n, className = '' }) {
  if (!n) return null;
  return <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-action-700 px-1 text-[11px] font-bold leading-none text-white ${className}`}>{n > 9 ? '9+' : n}<span className="sr-only"> new</span></span>;
}

// The same person rides along today and drives tomorrow: one tap, the same pages around it.
function RoleSwitch({ role }) {
  return (
    <div role="group" aria-label="Use RideMate as" className="rm-segments" style={{ '--n': 2, '--at': role === 'driver' ? 1 : 0 }}>
      {[['passenger', 'Passenger', P], ['driver', 'Driver', `${P}/drive`]].map(([id, label, to]) => <Link key={id} to={to} aria-current={role === id ? 'true' : undefined}>{label}</Link>)}
    </div>
  );
}

function OfflineBar() {
  const [state, setState] = useState(() => (navigator.onLine === false ? 'offline' : ''));
  useEffect(() => {
    let timer;
    const off = () => { clearTimeout(timer); setState('offline'); };
    const on = () => { setState('back'); timer = setTimeout(() => setState(''), 3000); };
    window.addEventListener('offline', off); window.addEventListener('online', on);
    return () => { clearTimeout(timer); window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);
  if (!state) return null;
  return (
    <p role="status" className={`flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-semibold ${state === 'offline' ? 'bg-rose-800 text-white' : 'bg-emerald-800 text-white'}`}>
      {state === 'offline' ? <><WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />You are offline. What you see may be old, and changes cannot be saved.</> : 'You are back online.'}
    </p>
  );
}

// A driver always sees that the position is being shared, on every page.
function SharingBar() {
  const live = useLiveSharing();
  if (!live.sharing) return null;
  return (
    <p className={`flex min-h-[44px] items-center justify-center gap-2 px-4 text-center text-sm font-semibold ${live.problem ? 'bg-amber-100 text-amber-950' : 'bg-emerald-800 text-white'}`}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${live.problem ? 'bg-amber-600' : 'live-dot bg-white'}`} />{live.problem === 'offline' ? 'No connection: your position waits' : live.problem ? 'Looking for the GPS signal' : 'You are sharing your position'}
      {live.bookingId ? <Link to={`${P}/trip/${live.bookingId}`} className="underline underline-offset-4">Open map</Link> : null}
    </p>
  );
}

// Used once around all RideMate pages (AppRoutes), so the header stays in place while pages change.
export default function RideMateLayout({ landing = false, children }) {
  const { isAuthenticated, role: account } = useAuth();
  const { pathname, search } = useLocation();
  const liveTrip = /\/trip\/[^/]+\/?$/.test(pathname); // the map has the screen for itself
  useEffect(() => (landing ? undefined : keepSharing()), [landing]);
  useEffect(() => rememberInvite(new URLSearchParams(search).get('invite')), [search]);
  const [flags, setFlags] = useState();
  const [counts, setCounts] = useState({});
  const { setRide: setShellCounts } = useShell();
  const [round, setRound] = useState(0);
  const [role, setRole] = useState(() => roleFor(pathname) ?? (localStorage.getItem(ROLE_KEY) === 'driver' ? 'driver' : 'passenger'));
  const top = [P, `${P}/drive`].includes(pathname.replace(/\/$/, ''));
  const member = isAuthenticated && account === 'customer';
  // While only registration is open, ride pages are paused and are not offered.
  const ridesOffered = import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY !== 'true';
  const items = NAV[role].filter((i) => ridesOffered || !i.ride);

  useEffect(() => { let live = true; getRideFlags().then((f) => { if (!live) return; setFlags(f); localStorage.setItem(OPEN_KEY, f.public_rides_enabled ? '1' : ''); }).catch(() => { if (live) setFlags({}); }); return () => { live = false; }; }, []);
  const refreshCounts = useCallback(async () => {
    if (!member || document.visibilityState === 'hidden') return;
    const { data } = await getRideCounts();
    if (data) { setCounts(data); setShellCounts(data); }
  }, [member, setShellCounts]);
  useEffect(() => { // the numbers refresh on every page change, and every minute while the page is in view
    refreshCounts();
    const timer = setInterval(refreshCounts, 60000);
    return () => clearInterval(timer);
  }, [refreshCounts, pathname]);
  useEffect(() => {
    const next = roleFor(pathname);
    if (next) { setRole(next); localStorage.setItem(ROLE_KEY, next); }
  }, [pathname]);
  const value = useMemo(() => ({ flags, counts, refreshCounts, role }), [flags, counts, refreshCounts, role]);

  const page = <Suspense fallback={<div className="rm-page"><Skeleton n={3} /></div>}>{children ?? <Fragment key={round}><Outlet /></Fragment>}</Suspense>;
  if (!landing) return (
    <RideContext.Provider value={value}>
      {liveTrip ? null : (
        <div className="sub-bar hidden md:block">
          <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-3 px-6 lg:gap-4">
            <nav aria-label="RideMate" className="rm-scroll -ml-3 flex h-full min-w-0 items-center overflow-x-auto">
              {items.map((i) => <NavLink key={i.to} to={i.to} end={i.end} className="sub-link">{i.label}<Count n={counts[i.count]} /></NavLink>)}
            </nav>
            <div className="ml-auto w-44 shrink-0 lg:w-56"><RoleSwitch role={role} /></div>
          </div>
        </div>
      )}
      {liveTrip ? null : <><OfflineBar /><SharingBar /></>}
      {(flags ? flags.public_rides_enabled === false : !localStorage.getItem(OPEN_KEY)) && ridesOffered ? (
        <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950">
          {flags?.maintenance_mode ? <p><span className="font-semibold">RideMate is paused for maintenance.</span> Please come back a little later.</p>
            : <p className={flags ? '' : 'invisible'}>Registration is open. <span className="font-semibold">Rides are not open yet</span>: they start after our safety and legal checks.</p>}
        </div>
      ) : null}
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {member ? <PullRefresh on={LISTS.test(pathname)} onRefresh={() => { refreshCounts(); setRound((n) => n + 1); }} /> : null}
        {top ? <div className="px-4 pt-3 md:hidden"><RoleSwitch role={role} /></div> : null}
        {liveTrip ? page : <div key={pathname} className="rm-page page-in">{page}</div>}
      </main>
      <AskHost />
    </RideContext.Provider>
  );

  return (
    <RideContext.Provider value={value}>
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <a href="#main" className="sr-only z-[60] rounded-lg bg-white px-4 py-3 font-semibold text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
        <PublicHeader from={P} />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">{page}</main>
        <AskHost />
      </div>
    </RideContext.Provider>
  );
}
