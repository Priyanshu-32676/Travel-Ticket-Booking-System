import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Car, Home, LifeBuoy, ListChecks, Menu, PlusCircle, Search, ShieldCheck, UserCheck, X } from 'lucide-react';
import { getRideFlags } from '../../services/rideBookingService';

const HOME = { to: '/ridemate', label: 'RideMate Home', icon: Home };
const ACCOUNT_ITEMS = [
  { to: '/customer/ridemate/verification', label: 'Verification', icon: ShieldCheck },
  { to: '/customer/ridemate/vehicles', label: 'My Vehicles', icon: Car },
  { to: '/customer/ridemate/join', label: 'Onboarding', icon: UserCheck },
];
const RIDE_ITEMS = [
  { to: '/customer/ridemate/find', label: 'Find', icon: Search },
  { to: '/customer/ridemate/offer', label: 'Offer', icon: PlusCircle },
  { to: '/customer/ridemate/rides', label: 'My Rides', icon: ListChecks },
  { to: '/customer/ridemate/safety', label: 'Safety', icon: LifeBuoy },
];

export default function RideMateLayout({ children, previewMode = false }) {
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // While only registration is open, ride pages are paused and should not be offered.
  const ridesOpen = import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY !== 'true';
  const allItems = ridesOpen ? [HOME, ...RIDE_ITEMS, ...ACCOUNT_ITEMS] : [HOME, ...ACCOUNT_ITEMS];
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let live = true;
    getRideFlags()?.then((f) => { if (live) setPaused(f?.public_rides_enabled === false); }).catch(() => {}); // the database still refuses rides
    return () => { live = false; };
  }, []);
  const bottomItems = ridesOpen ? [HOME, ...RIDE_ITEMS] : allItems;

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-20 text-[#101828] md:pb-8">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/ridemate" className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="YatraSetu" className="h-8 w-8 rounded-lg bg-white p-0.5" />
            <span className="text-base font-bold tracking-tight sm:text-lg">
              YatraSetu <span className="text-glow">RideMate</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium text-slate-200 lg:flex">
            {allItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`transition hover:text-white ${pathname === item.to ? 'font-bold text-glow' : ''}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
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
            className="rounded-lg p-2 text-slate-200 hover:bg-white/10 lg:hidden"
            aria-label="Toggle menu"
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {drawerOpen ? (
          <div className="border-t border-white/10 bg-ink-soft px-4 py-3 lg:hidden">
            <div className="flex flex-col gap-2 text-sm">
              {allItems.map((item) => (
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

      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">
        {paused ? <p role="status" className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">Rides are not open yet. You can join, add your vehicle and upload documents now. Offering, finding and booking rides will start after our safety and legal checks.</p> : null}
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="badge-room fixed bottom-0 left-0 right-0 z-40 flex border-t border-slate-200 bg-white py-2 md:hidden" aria-label="Mobile RideMate navigation">
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-1 flex-col items-center gap-0.5 text-[11px] font-semibold ${active ? 'text-action-700' : 'text-[#667085]'}`}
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
