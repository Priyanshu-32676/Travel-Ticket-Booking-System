import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgePercent,
  BarChart3,
  Globe,
  PartyPopper,
  CreditCard,
  RotateCcw,
  FileSpreadsheet,
  FileText,
  Inbox,
  History,
  Car,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Ticket,
  Users,
  X,
  Banknote,
  BellRing,
  Bus,
  Gauge,
  Gavel,
  HeartPulse,
  IdCard,
  LifeBuoy,
  Plane,
  Search,
  Settings2,
  TrainFront,
  UserRoundCheck, UserX,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import logoImg from '../../assets/logo.png';
import ThemeSwitch from '../common/ThemeSwitch';
import InactivityWarningBanner from '../common/InactivityWarningBanner';
import { getAdminActionCounts } from '../../services/adminService';
import { refundCaseAction } from '../../services/refundCaseService';
import { COMPANY } from '../../config/brand';

// Every page of the administration, in the groups an administrator looks for. `find`: other words that lead to it.
const ride = (section) => `/admin/ridemate?section=${section}`;
const GROUPS = [
  ['Overview', [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, find: 'overview money revenue analytics' },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3, find: 'revenue earnings csv' },
    { to: '/admin/history', label: 'History and records', icon: History, find: 'audit log' },
  ]],
  ['Bookings', [
    { to: '/admin/requests', label: 'New requests', icon: Inbox, badge: 'newRequests', find: 'booking' },
    { to: '/admin/bookings', label: 'All bookings', icon: FileText },
    { to: '/admin/bookings?type=Train', label: 'Train', icon: TrainFront, find: 'railway' },
    { to: '/admin/bookings?type=Flight', label: 'Flight', icon: Plane, find: 'air' },
    { to: '/admin/bookings?type=Bus', label: 'Bus', icon: Bus, find: 'coming soon' },
    { to: '/admin/quotations', label: 'Quotations', icon: FileSpreadsheet, find: 'price quote' },
    { to: '/admin/tickets', label: 'Tickets', icon: Ticket, badge: 'ticketsNeeded', find: 'upload pdf' },
  ]],
  ['Money', [
    { to: '/admin/payments', label: 'Payments', icon: CreditCard, find: 'history razorpay receipts' },
    { to: '/admin/refunds', label: 'Refunds', icon: RotateCcw, badge: 'refunds' },
    { to: ride('payments'), label: 'Settlements', icon: Banknote, find: 'driver payout utr upi ridemate' },
  ]],
  ['RideMate', [
    { to: '/admin/ridemate', label: 'RideMate', icon: Car, find: 'overview pooling' },
    { to: ride('drivers'), label: 'Drivers', icon: UserRoundCheck },
    { to: ride('identity'), label: 'Verification', icon: IdCard, find: 'documents licence kyc check' },
    { to: ride('settings'), label: 'RideMate settings', icon: Settings2, find: 'payment switch fee fuel' },
  ]],
  ['Customers', [
    { to: '/admin/customers', label: 'Customers', icon: Users, find: 'users accounts' },
    { to: '/admin/account-deletions', label: 'Account deletions', icon: UserX, find: 'delete remove data privacy' },
    { to: '/admin/feedback', label: 'Feedback', icon: MessageSquare, find: 'ratings reviews' },
    { to: ride('reports'), label: 'Customer support', icon: LifeBuoy, find: 'complaints safety reports help' },
    { to: ride('communication'), label: 'Notifications', icon: BellRing, find: 'email push messages communication' },
  ]],
  ['Promotion', [
    { to: '/admin/coupons', label: 'Coupons', icon: BadgePercent, find: 'discount offers codes' },
    { to: '/admin/campaigns', label: 'Campaigns', icon: PartyPopper, find: 'festival banner season' },
  ]],
  ['System', [
    { to: '/admin/website', label: 'Website and app', icon: Globe, find: 'announcement contact social' },
    { to: '/admin/settings', label: 'Settings', icon: Settings, find: 'policies bus flight admins agency' },
    { to: '/admin/security', label: 'Security', icon: ShieldCheck, find: 'sign-in authenticator mfa password' },
    { to: ride('legal'), label: 'Legal and compliance', icon: Gavel, find: 'policies approval' },
    { to: ride('maps'), label: 'API usage', icon: Gauge, find: 'ola maps quota' },
    { to: ride('health'), label: 'System health', icon: HeartPulse, find: 'status errors backup' },
  ]],
];

// What may wait for somebody, always in sight at the top.
const OPEN = [['newRequests', '/admin/requests', 'New requests', Inbox], ['ticketsNeeded', '/admin/tickets', 'Tickets', Ticket], ['refunds', '/admin/refunds', 'Refunds', RotateCcw]];

function sidebarLinkClass(isActive) {
  return `a-link ${isActive ? 'is-here' : ''}`;
}

export default function AdminSidebarLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refundCount, setRefundCount] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState({
    newRequests: 0,
    paymentsToVerify: 0,
    ticketsNeeded: 0,
  });
  const { user, signOut } = useAuth();

  useEffect(() => {
    let active = true;
    async function loadCounts() {
      const { data } = await getAdminActionCounts();
      if (active && data) setCounts(data);
    }
    loadCounts();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    refundCaseAction('count').then(result => { if (active) setRefundCount(Number(result.pending) || 0); }).catch(() => {});
    return () => { active = false; };
  }, [location.pathname]);

  const all = { ...counts, refunds: refundCount };
  const adminName =
    user?.user_metadata?.full_name || user?.email || 'Administrator';

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = GROUPS.map(([label, items]) => ({ label, items: items.filter((i) => (isRideMateEnabled() || !i.to.startsWith('/admin/ridemate')) && words.every((w) => `${i.label} ${label} ${i.find ?? ''}`.toLowerCase().includes(w))) })).filter((g) => g.items.length);
  const here = `${location.pathname}${location.search}`;
  const exact = GROUPS.some(([, items]) => items.some((i) => i.to.includes('?') && i.to === here)); // "Train" is open, not also "All bookings"

  useEffect(() => { document.querySelector('.a-nav .is-here')?.scrollIntoView?.({ block: 'nearest' }); }, [here]);
  const isHere = ({ to, end }) => (to.includes('?') ? to === here : end ? location.pathname === to : !exact && (location.pathname === to || location.pathname.startsWith(`${to}/`)));
  const place = GROUPS.flatMap(([group, items]) => items.map((i) => ({ ...i, group }))).find(isHere);

  return (
    <div className="v-admin min-h-[100dvh] text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Mobile drawer backdrop */}
      {sidebarOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
        />
      ) : null}

      <aside
        id="admin-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] a-side w-[272px] on-dark flex-col text-white transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-[68px] shrink-0 items-center justify-between px-5">
          <Link to="/admin" className="flex items-center gap-3 font-display text-xl font-extrabold tracking-tight text-white">
            <img
              src={logoImg}
              alt={COMPANY}
              width={32}
              height={32}
              className="h-10 w-10 shrink-0 rounded-xl bg-snow object-contain p-1"
            />
            <span className="truncate">{COMPANY}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-slate-300 hover:bg-ink-soft lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Admin navigation"
          className="a-nav flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-1"
        >
          <label className="relative block">
            <span className="sr-only">Find a page</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && words.length && groups.length) { navigate(groups[0].items[0].to); setQuery(''); setSidebarOpen(false); } }} placeholder="Find a page" className="a-find" />
          </label>
          {groups.length ? null : <p className="px-3 text-sm text-slate-300">No page with this name.</p>}
          {groups.map((group) => (
            <div key={group.label}>
              <p className="a-group">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon, end, badge }) => { const count = badge ? all[badge] : 0; const active = isHere({ to, end }); return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? 'page' : undefined}
                    className={sidebarLinkClass(active)}
                    onClick={() => { setSidebarOpen(false); setQuery(''); }}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                    {count > 0 ? (
                      <span key={count} className="a-count pop">
                        {count}
                      </span>
                    ) : null}
                  </Link>
                ); })}
              </div>
            </div>
          ))}
        </nav>

        <div className="a-me">
          <p className="truncate text-sm font-medium text-white">{adminName}</p>
          {user?.email && adminName !== user.email ? (
            <p className="truncate text-xs text-slate-400">{user.email}</p>
          ) : null}
          <ThemeSwitch names className="is-navy mt-3" />
          <button
            type="button"
            onClick={signOut}
            className="a-out"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="flex min-h-[100dvh] flex-col lg:pl-[284px]">
        <header className="a-bar">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-expanded={sidebarOpen}
            aria-controls="admin-sidebar"
            aria-label="Open admin menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-ink shadow-card lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="a-where">{place ? <><span>{place.group}</span><strong>{place.label}</strong></> : <strong>Administration</strong>}</p>
          <ul aria-label="Waiting for you" className="a-open">{OPEN.filter(([k]) => all[k]).map(([k, to, label, Icon]) => <li key={k}><Link to={to} aria-label={`${label}: ${all[k]}`}><Icon className="h-[18px] w-[18px]" aria-hidden="true" /><span className="max-xl:hidden">{label}</span><b>{all[k]}</b></Link></li>)}</ul>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1480px] min-w-0 flex-1 p-4 sm:p-6 lg:px-8 lg:pb-12 lg:pt-4">
          <InactivityWarningBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
