import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, Bell, Car, CircleUserRound, FileText, Gauge, Home, LifeBuoy, ListChecks, LogOut, Megaphone, Menu, MessageSquareText, PlusCircle, Search, ShieldCheck, Wallet, WifiOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getRideCounts, getRideFlags } from '../../services/rideBookingService';
import { rememberInvite } from '../../services/rideNoticeService';
import { RideContext } from './rideContext';
import { keepSharing, useLiveSharing } from '../../services/liveSharing';
import PullRefresh from '../layout/PullRefresh';
import { AskHost, Button, Sheet, Skeleton } from './ui';
import { BRAND } from '../../config/brand';

const P = '/customer/ridemate';
const NAV = {
  passenger: [
    { to: P, end: true, label: 'Home', icon: Home }, { to: `${P}/find`, label: 'Find', long: 'Find a ride', icon: Search, ride: true },
    { to: `${P}/request`, long: 'Request a ride', label: 'Request', icon: Megaphone, ride: true, desktop: true },
    { to: `${P}/rides`, end: true, label: 'My trips', icon: ListChecks, ride: true }, { to: `${P}/messages`, label: 'Messages', icon: MessageSquareText, count: 'messages', ride: true },
  ],
  driver: [
    { to: `${P}/drive`, label: 'Dashboard', icon: Gauge }, { to: `${P}/offer`, label: 'Publish', long: 'Publish a ride', icon: PlusCircle, ride: true },
    { to: `${P}/rides`, end: true, label: 'My trips', icon: ListChecks, count: 'booking_requests', ride: true }, { to: `${P}/vehicles`, label: 'Vehicles', icon: Car, desktop: true },
    { to: `${P}/messages`, label: 'Messages', icon: MessageSquareText, count: 'messages', ride: true },
  ],
};
// The same five places for everybody on a phone.
const TABS = [
  { to: P, end: true, label: 'Home', icon: Home }, { to: `${P}/find`, label: 'Find ride', icon: Search, ride: true }, { to: `${P}/offer`, label: 'Publish ride', icon: PlusCircle, ride: true },
  { to: `${P}/rides`, end: true, label: 'My trips', icon: ListChecks, count: 'booking_requests', ride: true }, { to: `${P}/account`, label: 'Profile', icon: CircleUserRound },
];
const MORE = [
  { to: `${P}/account`, label: 'Profile', icon: CircleUserRound }, { to: `${P}/payments`, label: 'Payments', icon: Wallet }, { to: `${P}/verification`, label: 'Verification', icon: ShieldCheck }, { to: `${P}/vehicles`, label: 'My vehicles', icon: Car }, { to: `${P}/safety`, label: 'Safety Centre', icon: LifeBuoy },
];
// Lists that a pull from the top loads again. Not the pages with a form or a map.
const LISTS = /^\/customer\/ridemate\/(drive|rides|messages|payments|notifications|vehicles)\/?$/;
const ROLE_KEY = 'ridemate_role';
const OPEN_KEY = 'ridemate_open'; // the last known answer, so the page does not jump while asking again
const roleFor = (path) => (/ridemate\/(drive|offer|vehicles)/.test(path) ? 'driver' : /ridemate(\/(find|request))?\/?$/.test(path) && path.startsWith(P) ? 'passenger' : null);

function Count({ n, className = '' }) {
  if (!n) return null;
  return <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-action-700 px-1 text-[11px] font-bold leading-none text-white ${className}`}>{n > 9 ? '9+' : n}<span className="sr-only"> new</span></span>;
}

function RoleSwitch({ role, onPick }) {
  return (
    <div role="group" aria-label="Use RideMate as" className="flex rounded-full bg-white/10 p-1 text-sm font-semibold">
      {[['passenger', 'Passenger', P], ['driver', 'Driver', `${P}/drive`]].map(([id, label, to]) => (
        <Link key={id} to={to} onClick={onPick} aria-current={role === id ? 'true' : undefined} className={`flex min-h-[36px] flex-1 items-center justify-center rounded-full px-4 transition-colors ${role === id ? 'bg-white text-ink' : 'text-slate-200 hover:text-white'}`}>{label}</Link>
      ))}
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
  const { isAuthenticated, role: account, signOut } = useAuth();
  const { pathname, search } = useLocation();
  const liveTrip = /\/trip\/[^/]+\/?$/.test(pathname); // the map has the screen for itself
  useEffect(() => (landing ? undefined : keepSharing()), [landing]);
  useEffect(() => rememberInvite(new URLSearchParams(search).get('invite')), [search]);
  const [flags, setFlags] = useState();
  const [counts, setCounts] = useState({});
  const [menu, setMenu] = useState(false);
  const [round, setRound] = useState(0);
  const [role, setRole] = useState(() => roleFor(pathname) ?? (localStorage.getItem(ROLE_KEY) === 'driver' ? 'driver' : 'passenger'));
  const menuRef = useRef(null);
  const navigate = useNavigate();
  const onTab = TABS.some((t) => t.to === pathname.replace(/\/$/, ''));
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(P));
  const member = isAuthenticated && account === 'customer';
  // While only registration is open, ride pages are paused and are not offered.
  const ridesOffered = import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY !== 'true';
  const items = NAV[role].filter((i) => ridesOffered || !i.ride);

  useEffect(() => { let live = true; getRideFlags().then((f) => { if (!live) return; setFlags(f); localStorage.setItem(OPEN_KEY, f.public_rides_enabled ? '1' : ''); }).catch(() => { if (live) setFlags({}); }); return () => { live = false; }; }, []);
  const refreshCounts = useCallback(async () => {
    if (!member || document.visibilityState === 'hidden') return;
    const { data } = await getRideCounts();
    if (data) setCounts(data);
  }, [member]);
  useEffect(() => { // the numbers refresh on every page change, and every minute while the page is in view
    refreshCounts();
    const timer = setInterval(refreshCounts, 60000);
    return () => clearInterval(timer);
  }, [refreshCounts, pathname]);
  useEffect(() => {
    setMenu(false);
    const next = roleFor(pathname);
    if (next) { setRole(next); localStorage.setItem(ROLE_KEY, next); }
  }, [pathname]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && window.innerWidth >= 1024 && !menuRef.current?.contains(e.target))) setMenu(false); };
    window.addEventListener('keydown', close); window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', close); };
  }, [menu]);
  const value = useMemo(() => ({ flags, counts, refreshCounts, role }), [flags, counts, refreshCounts, role]);

  const row = 'flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink hover:bg-slate-100';
  const links = (
    <>
      {member ? <div className="mb-2 rounded-2xl bg-ink p-2 lg:hidden"><RoleSwitch role={role} /></div> : null}
      <ul className="space-y-0.5">
        {member ? [...items.filter((i) => i.desktop).map((i) => ({ ...i, label: i.long ?? i.label, phone: true })), ...MORE.filter((m) => !items.some((i) => i.to === m.to))].map((i) => (
          <li key={i.to} className={i.phone ? 'lg:hidden' : ''}><Link to={i.to} className={row}><i.icon className="h-5 w-5 text-slate-600" aria-hidden="true" />{i.label}</Link></li>
        )) : null}
        <li><Link to="/ridemate/policies" className={row}><FileText className="h-5 w-5 text-slate-600" aria-hidden="true" />Policies</Link></li>
        {landing ? null : <li><Link to="/ridemate" className={row}><ArrowLeftRight className="h-5 w-5 text-slate-600" aria-hidden="true" />About RideMate</Link></li>}
        <li><Link to={member ? '/customer' : '/'} className={row}><Home className="h-5 w-5 text-slate-600" aria-hidden="true" />Back to {BRAND}</Link></li>
        {member ? <li><button type="button" onClick={() => signOut()} className={row}><LogOut className="h-5 w-5 text-slate-600" aria-hidden="true" />Log out</button></li> : null}
      </ul>
      {!isAuthenticated ? <div className="mt-3 grid grid-cols-2 gap-3"><Button to="/login" state={{ from: { pathname: P } }} variant="secondary">Log in</Button><Button to={`${P}/join`}>Join RideMate</Button></div> : null}
    </>
  );
  const page = <Suspense fallback={<div className="rm-page"><Skeleton n={3} /></div>}>{children ?? <Fragment key={round}><Outlet /></Fragment>}</Suspense>;

  return (
    <RideContext.Provider value={value}>
      <div className={`flex min-h-screen flex-col bg-slate-50 text-slate-900 ${member ? 'pb-20 md:pb-0' : ''}`}>
        <a href="#main" className="sr-only z-[60] rounded-lg bg-white px-4 py-3 font-semibold text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
        <header className={`sticky top-0 z-40 bg-ink text-white ${member ? 'max-md:border-b max-md:border-slate-200/80 max-md:bg-white/95 max-md:text-ink max-md:backdrop-blur md:on-dark' : 'on-dark'}`}>
          <div className={`mx-auto flex ${member ? 'h-14 md:h-16' : 'h-16'} max-w-[1240px] items-center px-4 sm:px-6 ${member ? 'gap-1 md:gap-3' : 'gap-3'}`}>
            {member && !onTab ? <button type="button" onClick={back} aria-label="Back" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10 max-md:hover:bg-slate-100 md:hidden"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button> : null}
            <Link to={member ? NAV[role][0].to : '/ridemate'} className="min-h-[44px] flex shrink-0 items-center gap-2.5" aria-label={`${BRAND} RideMate`}>
              <img src="/icon-192.png" alt="" width="36" height="36" className={`h-9 w-9 rounded-lg bg-white p-0.5 ${member && !onTab ? 'max-[380px]:hidden' : ''}`} />
              <span className="font-display text-lg font-bold tracking-tight">{member ? <span className="max-[380px]:sr-only">{BRAND} </span> : `${BRAND} `}<span className={member ? 'text-action-700 md:text-glow' : 'text-glow'}>RideMate</span></span>
            </Link>
            {member ? (
              <nav aria-label="RideMate" className="ml-4 hidden items-center gap-1 md:flex">
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${i.desktop ? 'max-lg:hidden' : ''} ${isActive ? 'bg-white/10 text-glow' : 'text-slate-200 hover:bg-white/5 hover:text-white'}`}>
                    <span className="max-xl:hidden">{i.long ?? i.label}</span><span className="xl:hidden">{i.label}</span><Count n={counts[i.count]} />
                  </NavLink>
                ))}
              </nav>
            ) : landing ? (
              <nav aria-label="On this page" className="ml-6 hidden gap-6 text-sm font-semibold text-slate-200 lg:flex"><a href="/ridemate#how-it-works" className="hover:text-white">How it works</a><a href="/ridemate#safety" className="hover:text-white">Safety</a><a href="/ridemate#questions" className="hover:text-white">Questions</a></nav>
            ) : null}
            <div className="ml-auto flex items-center gap-0.5 md:gap-1.5" ref={menuRef}>
              {member ? <div className="mr-1 hidden lg:block"><RoleSwitch role={role} /></div> : null}
              {!isAuthenticated ? <><Link to="/login" state={{ from: { pathname: P } }} className="hidden min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold text-slate-200 hover:text-white md:flex">Log in</Link><Button to={`${P}/join`} small className="max-md:hidden">Join RideMate</Button></> : null}
              {member && ridesOffered ? <Link to={`${P}/messages`} aria-label={`Messages${counts.messages ? `, ${counts.messages} new` : ''}`} className="relative grid h-11 w-11 place-items-center rounded-full hover:bg-slate-100 md:hidden"><MessageSquareText className="h-5 w-5" aria-hidden="true" />{counts.messages ? <span aria-hidden="true" className="absolute right-1 top-1"><Count n={counts.messages} /></span> : null}</Link> : null}
              {member ? <Link to={`${P}/notifications`} aria-label={`Notifications${counts.notifications ? `, ${counts.notifications} new` : ''}`} className="relative grid h-11 w-11 place-items-center rounded-full hover:bg-slate-400/20"><Bell className="h-5 w-5" aria-hidden="true" />{counts.notifications ? <span aria-hidden="true" className="absolute right-1.5 top-1.5"><Count n={counts.notifications} /></span> : null}</Link> : null}
              <button type="button" onClick={() => setMenu((m) => !m)} aria-label="Toggle navigation" aria-expanded={menu} className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-400/20">{member ? <><CircleUserRound className="hidden h-6 w-6 lg:block" aria-hidden="true" /><Menu className="h-6 w-6 lg:hidden" aria-hidden="true" /></> : <Menu className="h-6 w-6" aria-hidden="true" />}</button>
              {menu ? <div className="absolute right-4 top-[60px] hidden w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift motion-enter sm:right-6 lg:block">{links}</div> : null}
            </div>
          </div>
        </header>
        <div className="lg:hidden"><Sheet open={menu && window.innerWidth < 1024} title="Menu" onClose={() => setMenu(false)}>{links}</Sheet></div>
        {liveTrip ? null : <><OfflineBar /><SharingBar /></>}
        {(flags ? flags.public_rides_enabled === false : !localStorage.getItem(OPEN_KEY)) && ridesOffered ? (
          <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950">
            {flags?.maintenance_mode ? <p><span className="font-semibold">RideMate is paused for maintenance.</span> Please come back a little later.</p>
              : <p className={flags ? '' : 'invisible'}>Registration is open. <span className="font-semibold">Rides are not open yet</span>: they start after our safety and legal checks.</p>}
          </div>
        ) : null}
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">{member ? <PullRefresh on={LISTS.test(pathname)} onRefresh={() => { refreshCounts(); setRound((n) => n + 1); }} /> : null}{landing ? page : <div key={pathname} className="rm-page rm-page-in">{page}</div>}</main>
        {member ? (
          <nav aria-label="Mobile RideMate navigation" className="badge-room rm-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white md:hidden">
            <ul className="flex">
              {TABS.filter((i) => ridesOffered || !i.ride).map((i) => (
                <li key={i.to} className="flex-1">
                  <NavLink to={i.to} end={i.end} className={({ isActive }) => `bottom-tab relative ${isActive ? 'text-action-700' : 'text-slate-600'}`}>
                    <span className="tab-pill"><i.icon className="h-5 w-5" aria-hidden="true" /></span>{i.label}{counts[i.count] ? <span className="absolute left-1/2 top-1 ml-1.5"><Count n={counts[i.count]} /></span> : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <AskHost />
      </div>
    </RideContext.Provider>
  );
}
