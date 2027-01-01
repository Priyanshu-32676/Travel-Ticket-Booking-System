import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Fragment, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import BottomNav from './BottomNav';
import PullRefresh from './PullRefresh';
import SiteNotice from '../common/SiteNotice';
import {
  ArrowLeft,
  BadgePercent,
  Bell,
  History,
  RotateCcw,
  FileText,
  Car,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Ticket,
  TrainFront,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import logoImg from '../../assets/logo.png';
import InactivityWarningBanner from '../common/InactivityWarningBanner';
import { listNotifications } from '../../services/notificationService';
import { BRAND, COMPANY } from '../../config/brand';

function sidebarLinkClass({ isActive }) {
  return `flex items-center justify-between gap-2 min-h-[44px] rounded-lg px-3 py-2 text-[15px] font-medium transition-colors ${
    isActive
      ? 'bg-ink text-white [&_svg]:text-glow'
      : 'text-slate-700 hover:bg-slate-100 hover:text-ink'
  }`;
}

// On a phone the arrow leads one level up. The places of the bottom bar have none.
const PLACES = ['/customer', '/customer/bookings', '/customer/profile'];
// Lists that a pull from the top loads again. Forms are not among them: what somebody typed must stay.
const LISTS = /^\/customer(\/(bookings|offers|tickets|payments|refunds|history|notifications))?\/?$/;
function placeAbove(path) {
  const here = path.replace(/\/$/, '');
  if (PLACES.includes(here)) return null;
  const inBooking = /^(\/customer\/bookings\/[^/]+)\/.+/.exec(here);
  return inBooking ? inBooking[1] : /^\/customer\/bookings\/(?!new$)/.test(here) ? '/customer/bookings' : '/customer';
}

export default function CustomerLayout() {
  const { pathname } = useLocation();
  const above = placeAbove(pathname);
  const filling = pathname === '/customer/bookings/new'; // the form has its own bar with the next step
  const [round, setRound] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { user, signOut } = useAuth();

  useEffect(() => {
    let active = true;
    async function loadUnread() {
      const { unreadCount: count } = await listNotifications();
      if (active) setUnreadCount(count || 0);
    }
    loadUnread();
    return () => {
      active = false;
    };
  }, [pathname]);

  const customerName =
    user?.user_metadata?.full_name || user?.email || 'Customer';

  const navItems = [
    { to: '/customer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/customer/bookings/new', label: 'New Booking', icon: PlusCircle },
    { to: '/customer/bookings', label: 'My Trips', icon: FileText, end: true },
    { to: '/customer/live-train-status', label: 'Live Train Status', icon: TrainFront },
    { to: '/customer/tickets', label: 'My Tickets', icon: Ticket },
    { to: '/customer/payments', label: 'Payment history', icon: History, end: true },
    { to: '/customer/refunds', label: 'Refund history', icon: RotateCcw },
    { to: '/customer/history', label: 'Travel history', icon: History, end: true },
    { to: '/customer/offers', label: 'Offers', icon: BadgePercent },
    ...(isRideMateEnabled() ? [{ to: '/ridemate', label: 'RideMate', icon: Car }] : []),
    {
      to: '/customer/notifications',
      label: 'Notifications',
      icon: Bell,
      count: unreadCount,
    },
    { to: '/customer/profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#F5F7FB] text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {sidebarOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
        />
      ) : null}

      <aside
        id="customer-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] w-[260px] flex-col border-r border-slate-200 bg-white transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4">
          <Link to="/customer" className="flex items-center gap-2.5 font-display text-base font-bold text-ink">
            <img
              src={logoImg}
              alt={COMPANY}
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 object-contain"
            />
            <span className="truncate">{COMPANY}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Customer navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          {navItems.map(({ to, label, icon: Icon, end, count }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={sidebarLinkClass}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </span>
              {count > 0 ? (
                <span key={count} className="pop rounded-full bg-action-700 px-2 py-0.5 text-xs font-semibold text-white">
                  {count}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-200 p-4">
          <p className="truncate text-sm font-medium text-slate-900">
            {customerName}
          </p>
          {user?.email && customerName !== user.email ? (
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          ) : null}
          <button
            type="button"
            onClick={signOut}
            className="btn-secondary mt-3 w-full"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="flex min-h-[100dvh] flex-col lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-slate-200 bg-white/95 px-2 backdrop-blur lg:hidden">
          {above ? (
            <Link to={above} aria-label="Back" className="top-button"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Link>
          ) : null}
          <Link to="/customer" className={`flex min-w-0 items-center gap-2 font-display text-base font-bold text-ink ${above ? '' : 'pl-2'}`}>
            <img src={logoImg} alt="" width={28} height={28} className="h-7 w-7 shrink-0 object-contain" /><span className="truncate">{BRAND}</span>
          </Link>
          <span className="ml-auto flex">
            <Link to="/customer/notifications" aria-label={unreadCount ? `Notifications, ${unreadCount} new` : 'Notifications'} className="top-button relative">
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadCount > 0 ? <span aria-hidden="true" className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-action-700 px-1 text-[10px] font-bold leading-none text-white">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
            </Link>
            <button type="button" onClick={() => setSidebarOpen(true)} aria-expanded={sidebarOpen} aria-controls="customer-sidebar" aria-label="Open customer menu" className="top-button">
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </span>
        </header>

        <main id="main-content" className={`mx-auto w-full min-w-0 max-w-7xl flex-1 p-4 sm:p-6 lg:p-8 ${filling ? '' : 'pb-24 sm:pb-24'}`}>
          <PullRefresh on={LISTS.test(pathname)} onRefresh={() => setRound((n) => n + 1)} />
          <InactivityWarningBanner />
          <Fragment key={round}><Outlet /></Fragment>
        </main>
      </div>
      {filling ? null : <><BottomNav /><SiteNotice high={above === '/customer/bookings'} /></>}
    </div>
  );
}
