import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Car, Home, Menu, ShieldCheck, UserCheck, X } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/ridemate', label: 'RideMate Home', icon: Home },
  { to: '/customer/ridemate/verification', label: 'Verification', icon: ShieldCheck },
  { to: '/customer/ridemate/vehicles', label: 'My Vehicles', icon: Car },
  { to: '/customer/ridemate/join', label: 'Onboarding', icon: UserCheck },
];

export default function RideMateLayout({ children, previewMode = false }) {
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-20 text-[#101828] md:pb-8">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B1739] text-white">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/ridemate" className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="YatraSetu" className="h-8 w-8 rounded-lg bg-white p-0.5" />
            <span className="text-base font-extrabold tracking-tight sm:text-lg">
              YatraSetu <span className="text-[#FF6B2C]">RideMate</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-200 md:flex">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`transition hover:text-white ${pathname === item.to ? 'font-bold text-[#FF9158]' : ''}`}
              >
                {item.label}
              </Link>
            ))}
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-slate-300">My Rides (Coming Soon)</span>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {previewMode ? (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300">
                Dev Preview
              </span>
            ) : null}
            <Link to="/" className="text-xs font-semibold text-slate-300 hover:text-white">
              Back to YatraSetu
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            className="rounded-lg p-2 text-slate-200 hover:bg-white/10 md:hidden"
            aria-label="Toggle menu"
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {drawerOpen ? (
          <div className="border-t border-white/10 bg-[#142653] px-4 py-3 md:hidden">
            <div className="flex flex-col gap-2 text-sm">
              {NAV_ITEMS.map((item) => (
                <Link key={item.to} to={item.to} onClick={() => setDrawerOpen(false)} className="py-1.5 text-slate-200">
                  {item.label}
                </Link>
              ))}
              <Link to="/" onClick={() => setDrawerOpen(false)} className="py-1.5 text-slate-300">
                Back to YatraSetu
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex border-t border-slate-200 bg-white py-2 md:hidden" aria-label="Mobile RideMate navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-1 flex-col items-center gap-0.5 text-[11px] font-semibold ${active ? 'text-[#FF6B2C]' : 'text-[#667085]'}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label.replace('RideMate ', '')}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
