import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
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
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import logoImg from '../../assets/logo.png';
import InactivityWarningBanner from '../common/InactivityWarningBanner';
import { getAdminActionCounts } from '../../services/adminService';
import { refundCaseAction } from '../../services/refundCaseService';

function sidebarLinkClass({ isActive }) {
  return `flex items-center justify-between gap-2 rounded-r-md border-l-4 px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'border-action-500 bg-brand-800 text-white'
      : 'border-transparent text-brand-100 hover:bg-brand-800/60 hover:text-white'
  }`;
}

export default function AdminSidebarLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refundCount, setRefundCount] = useState(0);
  const location = useLocation();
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

  const adminName =
    user?.user_metadata?.full_name || user?.email || 'Administrator';

  const groups = [
    {
      label: 'Overview',
      items: [
        { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
        { to: '/admin/history', label: 'History & records', icon: History },
      ],
    },
    {
      label: 'Operations',
      items: [
        {
          to: '/admin/requests',
          label: 'Booking Requests',
          icon: Inbox,
          count: counts.newRequests,
        },
        { to: '/admin/bookings', label: 'All Bookings', icon: FileText },
        {
          to: '/admin/payments',
          label: 'Payment history',
          icon: CreditCard,
        },
        { to: '/admin/refunds', label: 'Refund Management', icon: RotateCcw, count: refundCount },
        {
          to: '/admin/tickets',
          label: 'Tickets',
          icon: Ticket,
          count: counts.ticketsNeeded,
        },
      ],
    },
    {
      label: 'Manage',
      items: [
        { to: '/admin/customers', label: 'Customers', icon: Users },
        { to: '/admin/quotations', label: 'Quotations', icon: FileSpreadsheet },
        { to: '/admin/feedback', label: 'Feedback', icon: MessageSquare },
        ...(isRideMateEnabled() ? [{ to: '/admin/ridemate', label: 'RideMate', icon: Car }] : []),
        { to: '/admin/settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900">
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
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] w-[260px] flex-col bg-brand-900 text-white transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-brand-800 px-4">
          <Link to="/admin" className="flex items-center gap-2.5 text-sm font-semibold text-white">
            <img
              src={logoImg}
              alt="YatraSetu Travels"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded bg-white object-contain p-0.5"
            />
            <span className="truncate">YatraSetu Travels</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-brand-100 hover:bg-brand-800 lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Admin navigation"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          {groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-200">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon, end, count }) => (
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
                      <span className="rounded-full bg-action-500 px-2 py-0.5 text-xs font-semibold text-white">
                        {count}
                      </span>
                    ) : null}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-brand-800 p-4">
          <p className="truncate text-sm font-medium text-white">{adminName}</p>
          {user?.email && adminName !== user.email ? (
            <p className="truncate text-xs text-brand-200">{user.email}</p>
          ) : null}
          <button
            type="button"
            onClick={signOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-brand-700 bg-brand-800 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="flex min-h-[100dvh] flex-col lg:pl-[260px]">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-expanded={sidebarOpen}
            aria-controls="admin-sidebar"
            aria-label="Open admin menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-brand-900">
            Admin Console
          </span>
        </header>

        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <InactivityWarningBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
