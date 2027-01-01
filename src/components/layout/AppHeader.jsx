import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, ChevronDown, CircleUserRound, FileText, LifeBuoy, LogOut, MapPin, MessageSquareText, ReceiptIndianRupee, ShieldCheck, Ticket, Car } from 'lucide-react';
import logo from '../../assets/logo-small.webp';
import ThemeSwitch from '../common/ThemeSwitch';
import { useAuth } from '../../hooks/useAuth';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { BRAND } from '../../config/brand';
import useHere from '../ridemate/useHere';
import { PLACES, isPlace, placeAbove, placeOf, titleOf } from './places';
import { useShell } from './shell';

const RidePlaceSheet = lazy(() => import('../ridemate/RidePlaceSheet'));
const C = '/customer', R = '/customer/ridemate';

const Dot = ({ n }) => (n ? <span aria-hidden="true" className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-action-700 px-1 text-[10px] font-bold leading-none text-white">{n > 9 ? '9+' : n}</span> : null);
const say = (name, n) => (n ? `${name}, ${n} new` : name);

// Where the person is. Next to the name of the app on the home page.
function HereButton() {
  const { here, setHere, busy } = useHere();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="-my-1.5 flex min-h-[32px] min-w-0 max-w-full items-center gap-0.5 text-left text-[13px] font-medium text-slate-600 hover:text-ink">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-action-700" aria-hidden="true" /><span className="sr-only">Your location: </span><span className="truncate">{busy ? 'Finding you…' : here?.displayName ?? 'Set your location'}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
      {open ? <Suspense fallback={null}><RidePlaceSheet title="Where are you?" value={here} onPick={setHere} onClose={() => setOpen(false)} /></Suspense> : null}
    </>
  );
}

function AccountMenu({ name, email, signOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current?.contains(e.target))) setOpen(false); };
    window.addEventListener('keydown', close); window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', close); };
  }, [open]);
  const row = 'flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink hover:bg-slate-100';
  const links = [
    [`${C}/profile`, 'Account', CircleUserRound], [`${C}/tickets`, 'My tickets', Ticket], [`${C}/payments`, 'Payments and receipts', ReceiptIndianRupee],
    ...(isRideMateEnabled() ? [[`${R}/vehicles`, 'My vehicles', Car], [`${R}/verification`, 'Verification', ShieldCheck], [`${R}/safety`, 'Safety Centre', LifeBuoy], ['/ridemate/policies', 'RideMate policies', FileText]] : []),
  ];
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account menu" className="flex h-11 items-center gap-1.5 rounded-full pl-1 pr-2 hover:bg-slate-100"><Face name={name} /><ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
      {open ? (
        <div className="menu-drop absolute right-0 top-[52px] z-50 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
          <div className="mb-1 border-b border-slate-100 px-3 pb-3 pt-2"><p className="truncate font-bold text-ink">{name || 'Your account'}</p><p className="truncate text-sm text-slate-500">{email}</p></div>
          <ul>{links.map(([to, label, Icon]) => <li key={to}><Link to={to} className={row}><Icon className="h-5 w-5 text-slate-500" aria-hidden="true" />{label}</Link></li>)}</ul>
          <div className="mt-1 border-t border-slate-100 px-1 py-2"><ThemeSwitch names /></div>
          <button type="button" onClick={() => signOut()} className={`${row} border-t border-slate-100`}><LogOut className="h-5 w-5 text-slate-500" aria-hidden="true" />Log out</button>
        </div>
      ) : null}
    </div>
  );
}
export const Face = ({ name, className = 'h-9 w-9 text-sm' }) => <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-ink font-bold text-white ${className}`}>{name?.trim() ? name.trim()[0].toUpperCase() : <CircleUserRound className="h-1/2 w-1/2" />}</span>;

// The one header for everything behind the sign-in: a bar with a way back on a phone, the places side by side on a wide screen.
export default function AppHeader() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { unread, ride } = useShell();
  const name = user?.user_metadata?.full_name ?? '';
  const bar = useRef(null);
  useEffect(() => { // over the picture of a main page the header is clear, until the page moves below it
    const look = () => bar.current?.toggleAttribute('data-moved', window.scrollY > 12);
    look(); window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [pathname]);
  const inRide = pathname.startsWith(R);
  const above = placeAbove(pathname);
  const home = pathname.replace(/\/+$/, '') === C;
  const rideHome = inRide && isPlace(pathname);
  const news = unread + (ride.notifications ?? 0);
  const bell = (inRide ? ride.notifications || !unread : !unread && ride.notifications) ? `${R}/notifications` : `${C}/notifications`;
  const messages = inRide && !pathname.endsWith('/messages') ? <Link to={`${R}/messages`} aria-label={say('Messages', ride.messages)} className="top-button relative"><MessageSquareText className="h-[22px] w-[22px]" aria-hidden="true" /><Dot n={ride.messages} /></Link> : null;
  const alerts = pathname.endsWith('/notifications') ? null : <Link to={bell} aria-label={say('Notifications', news)} className="top-button relative"><Bell className="h-[22px] w-[22px]" aria-hidden="true" /><Dot n={news} /></Link>;
  // In the app itself the arrow goes back the way one came; after opening a link it goes one level up. Around a payment it is always one level up.
  const back = (e) => { if (window.history.state?.idx > 0 && !/^\/customer\/bookings\//.test(pathname)) { e.preventDefault(); navigate(-1); } };
  return (
    <header ref={bar} className="app-header">
      <div className="flex h-14 items-center gap-1 px-2 md:hidden">
        {above ? <><Link to={above} onClick={back} aria-label="Back" className="top-button"><ArrowLeft className="h-[22px] w-[22px]" aria-hidden="true" /></Link><p aria-hidden="true" className="bar-title min-w-0 flex-1 truncate text-[17px] font-bold tracking-tight text-ink">{titleOf(pathname)}</p></>
          : home || rideHome ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-2">
              <img src={logo} alt="" width={34} height={34} className="logo h-[34px] w-[34px] shrink-0 object-contain" />
              <div className="min-w-0 flex-1 leading-tight"><p className="truncate text-[17px] font-extrabold tracking-tight text-ink">{rideHome ? <>Ride<span className="text-action-700">Mate</span></> : BRAND}</p><HereButton /></div>
            </div>
          ) : <p aria-hidden="true" className="min-w-0 flex-1 truncate pl-2 text-xl font-extrabold tracking-tight text-ink">{titleOf(pathname)}</p>}
        {messages}{alerts}
        {home ? <Link to={`${C}/profile`} aria-label="Your account" className="top-button"><Face name={name} className="h-8 w-8 text-[13px]" /></Link> : null}
      </div>
      <div className="mx-auto hidden h-16 max-w-[1180px] items-center gap-2 px-6 md:flex">
        <Link to={C} aria-label={`${BRAND}, home`} className="mr-4 flex min-h-[44px] items-center gap-2.5 text-lg font-extrabold tracking-tight text-ink"><img src={logo} alt="" width={34} height={34} className="logo h-[34px] w-[34px] object-contain" />{BRAND}</Link>
        <nav aria-label="Customer navigation" className="flex h-full items-center">
          {PLACES.filter((i) => i.label !== 'Account' && (!i.ride || isRideMateEnabled())).map((i) => <Link key={i.to} to={i.to} aria-current={placeOf(pathname) === i.to && !pathname.endsWith('/offers') && !pathname.endsWith('live-train-status') ? 'page' : undefined} className="top-link">{i.label}</Link>)}
          <NavLink to={`${C}/offers`} className="top-link">Offers</NavLink>
          <NavLink to={`${C}/live-train-status`} className="top-link max-lg:hidden">Live train status</NavLink>
        </nav>
        <span className="ml-auto flex items-center gap-1">{messages}{alerts}<AccountMenu name={name} email={user?.email} signOut={signOut} /></span>
      </div>
    </header>
  );
}
