import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, TrainFront, X } from 'lucide-react';
import logo from '../../assets/logo.png';
import { useAuth } from '../../hooks/useAuth';
import { useAgencySettings } from '../../hooks/useAgencySettings';

function navLinkClass({ isActive }) {
  return `min-h-[44px] inline-flex items-center px-3 py-2 text-sm font-semibold transition-colors ${
    isActive ? 'text-[#F97316]' : 'text-slate-700 hover:text-[#0B1739]'
  }`;
}

export default function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, role, signOut } = useAuth();
  const { settings } = useAgencySettings();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function scrollToSection(id) {
    setMenuOpen(false);
    if (location.pathname !== '/') {
      navigate(`/#${id}`);
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F7FB] text-[#0F172A]">
      <header
        className={`sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur transition-shadow ${
          scrolled ? 'shadow-md' : ''
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img src={logo} alt="YatraSetu Travels" className="h-9 w-9 rounded-xl object-contain" />
            <div className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight text-[#0B1739]">
                YatraSetu <span className="text-[#F97316]">Travels</span>
              </span>
              <span className="block text-[10px] font-medium text-[#475569]">Personal Travel Assistance</span>
            </div>
          </Link>

          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Primary navigation">
            <NavLink to="/" end className={navLinkClass}>Home</NavLink>
            <NavLink to="/services" className={navLinkClass}>Services</NavLink>
            <a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold text-brand-800 hover:text-action-700">
              <TrainFront className="h-4 w-4" aria-hidden="true" /> Live Train Status
            </a>
            <NavLink to="/about" className={navLinkClass}>About Us</NavLink>
            <NavLink to="/contact" className={navLinkClass}>Contact Us</NavLink>
            {isRideMateEnabled() ? <NavLink to="/ridemate" className={navLinkClass}>RideMate</NavLink> : (<button
              type="button"
              onClick={() => scrollToSection('ridemate-promo')}
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 text-sm font-semibold text-slate-700 hover:text-[#0B1739]"
            >
              RideMate
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">
                Coming Soon
              </span>
            </button>)}
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="inline-flex min-h-[44px] items-center px-3 py-2 text-sm font-semibold text-slate-700 hover:text-[#0B1739]"
            >
              How It Works
            </button>
          </nav>

          <div className="hidden items-center gap-2.5 xl:flex">
            {isAuthenticated ? (
              <>
                <Link
                  to={role === 'admin' ? '/admin' : '/customer'}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-semibold text-[#0B1739] hover:bg-slate-50"
                >
                  Dashboard
                </Link>
                <Link
                  to={role === 'admin' ? '/admin/settings' : '/customer/profile'}
                  className="inline-flex min-h-[44px] items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:text-[#0B1739]"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-[#0B1739] px-4 py-2 text-sm font-semibold text-white hover:bg-[#142650]"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center rounded-xl px-4 py-2 text-sm font-semibold text-[#0B1739] hover:bg-slate-100"
                >
                  Login
                </Link>
                <Link
                  to="/#booking-panel"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-[#C2410C] px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#9A3412]"
                >
                  Book Now
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E2E8F0] text-[#0B1739] xl:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen ? (
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-4 xl:hidden">
            <div className="flex flex-col gap-1">
              <NavLink to="/" end className={navLinkClass}>Home</NavLink>
              <NavLink to="/services" className={navLinkClass}>Services</NavLink>
              <a href="/live-train-status" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="inline-flex min-h-[44px] items-center gap-2 px-3 text-sm font-semibold text-brand-800">
                <TrainFront className="h-4 w-4" aria-hidden="true" /> Live Train Status
              </a>
              <NavLink to="/about" className={navLinkClass}>About Us</NavLink>
              <NavLink to="/contact" className={navLinkClass}>Contact Us</NavLink>
              {isRideMateEnabled() ? <NavLink to="/ridemate" className={navLinkClass}>RideMate</NavLink> : (<button
                type="button"
                onClick={() => scrollToSection('ridemate-promo')}
                className="flex min-h-[44px] items-center justify-between px-3 py-2 text-left text-sm font-semibold text-slate-700"
              >
                <span>RideMate</span>
                <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">Coming Soon</span>
              </button>)}
              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className="min-h-[44px] px-3 py-2 text-left text-sm font-semibold text-slate-700"
              >
                How It Works
              </button>
              <NavLink to="/contact" className={navLinkClass}>Contact</NavLink>
              <div className="mt-3 flex gap-2 border-t border-[#E2E8F0] pt-3">
                {isAuthenticated ? (
                  <>
                    <Link to={role === 'admin' ? '/admin' : '/customer'} className="flex-1 rounded-xl border border-[#E2E8F0] py-2.5 text-center text-sm font-semibold text-[#0B1739]">Dashboard</Link>
                    <button type="button" onClick={signOut} className="flex-1 rounded-xl bg-[#0B1739] py-2.5 text-sm font-semibold text-white">Logout</button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="flex-1 rounded-xl border border-[#E2E8F0] py-2.5 text-center text-sm font-semibold text-[#0B1739]">Login</Link>
                    <Link to="/#booking-panel" className="flex-1 rounded-xl bg-[#C2410C] py-2.5 text-center text-sm font-bold text-white">Book Now</Link>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-[#E2E8F0] bg-[#0B1739] text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2.5">
              <img src={logo} alt="YatraSetu Travels" className="h-9 w-9 rounded-xl bg-white p-0.5 object-contain" />
              <span className="text-base font-extrabold text-white">YatraSetu Travels</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Personal booking assistance for train, Tatkal, flight, and bus journeys with transparent quotations and digital ticket delivery.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">Services</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><Link to="/services" className="hover:text-white">Train Tickets</Link></li>
              <li><Link to="/services" className="hover:text-white">Tatkal Assistance</Link></li>
              <li><Link to="/services" className="hover:text-white">Flight Tickets</Link></li>
              <li><Link to="/services" className="hover:text-white">Bus Tickets</Link></li>
              <li>{isRideMateEnabled() ? <Link to="/ridemate" className="hover:text-white">RideMate</Link> : (<button type="button" onClick={() => scrollToSection('ridemate-promo')} className="hover:text-white">RideMate (Coming Soon)</button>)}</li>
              <li><button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-white">How It Works</button></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">Quick Links</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><Link to="/" className="hover:text-white">Home</Link></li>
              <li><Link to="/services" className="hover:text-white">Services</Link></li>
              <li><a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="hover:text-white">Live Train Status</a></li>
              <li><Link to="/about" className="hover:text-white">About Us</Link></li>
              <li><Link to="/register" className="hover:text-white">Create account</Link></li>
              <li><Link to="/customer/bookings" className="hover:text-white">My Bookings</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
              <li><button type="button" onClick={() => scrollToSection('faq')} className="hover:text-white">FAQ</button></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">Support &amp; Policies</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {settings?.email?.trim() ? <li><a href={`mailto:${settings.email.trim()}`} className="hover:text-white">{settings.email.trim()}</a></li> : null}
              {settings?.phone?.trim() ? <li><a href={`tel:${settings.phone.trim().replace(/\s+/g, '')}`} className="hover:text-white">{settings.phone.trim()}</a></li> : null}
              {settings?.address?.trim() ? <li className="text-slate-400">{settings.address.trim()}</li> : null}
              <li><Link to="/terms" className="hover:text-white">Terms and Conditions</Link></li>
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/refund-policy" className="hover:text-white">Refund and Cancellation Policy</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-slate-400">
          &copy; {new Date().getFullYear()} YatraSetu Travels. All rights reserved. &bull; Built by Kumar Priyanshu &amp; Ashu Kumar
        </div>
      </footer>
    </div>
  );
}
