import { useAuth } from '../../hooks/useAuth';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

export default function RideMateNavbar() {
  const { isAuthenticated, role } = useAuth();
  const dashboard = role === 'admin' ? '/admin' : '/customer';
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B1739] text-white">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-3.5 sm:px-6">
        <Link to="/ridemate" className="flex items-center gap-2.5">
          <img src="/favicon.png" alt="YatraSetu" className="h-9 w-9 rounded-lg bg-white p-0.5" />
          <span className="text-lg font-extrabold tracking-tight">
            YatraSetu <span className="text-[#FF6B2C]">RideMate</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-200 md:flex">
          <a href="#search-panel" className="transition hover:text-white">Find a Ride</a>
          <a href="#search-panel" className="transition hover:text-white">Offer a Ride</a>
          <a href="#how-it-works" className="transition hover:text-white">How It Works</a>
          <a href="#safety" className="transition hover:text-white">Safety</a>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link to="/" className="text-sm font-medium text-slate-300 transition hover:text-white">
            Back to YatraSetu
          </Link>
          <Link to={isAuthenticated ? dashboard : '/login'} state={isAuthenticated ? undefined : { from: { pathname: '/ridemate' } }} className="rounded-xl border border-white/25 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
            {isAuthenticated ? 'Dashboard' : 'Login'}
          </Link>
          <Link to="/customer/ridemate/join" className="rounded-xl bg-[#FF6B2C] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#FF9158]">
            Get Started
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="rounded-lg p-2 text-slate-200 hover:bg-white/10 md:hidden"
          aria-label="Toggle navigation"
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-white/10 bg-[#142653] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium">
            <a href="#search-panel" onClick={() => setOpen(false)} className="py-1 text-slate-200">Find a Ride</a>
            <a href="#how-it-works" onClick={() => setOpen(false)} className="py-1 text-slate-200">How It Works</a>
            <a href="#safety" onClick={() => setOpen(false)} className="py-1 text-slate-200">Safety</a>
            <Link to="/" onClick={() => setOpen(false)} className="py-1 text-slate-300">Back to YatraSetu</Link>
            <div className="mt-2 flex gap-2">
              <Link to={isAuthenticated ? dashboard : '/login'} state={isAuthenticated ? undefined : { from: { pathname: '/ridemate' } }} className="flex-1 rounded-xl border border-white/25 py-2.5 text-center font-semibold text-white">{isAuthenticated ? 'Dashboard' : 'Login'}</Link>
              <Link to="/customer/ridemate/join" className="flex-1 rounded-xl bg-[#FF6B2C] py-2.5 text-center font-bold text-white">Get Started</Link>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
