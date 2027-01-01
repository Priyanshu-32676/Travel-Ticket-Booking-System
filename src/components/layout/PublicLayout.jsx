import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import LoadingState from '../common/LoadingState';
import { Menu, TrainFront, X } from 'lucide-react';
import BottomNav from './BottomNav';
import logo from '../../assets/logo-small.webp';
import SiteNotice from '../common/SiteNotice';
import { useAuth } from '../../hooks/useAuth';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { scrollToElement } from '../../utils/scroll';
import { BRAND, COMPANY, TAGLINE } from '../../config/brand';

const SOCIAL = [['app_url', 'Android app'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X'], ['youtube', 'YouTube'], ['linkedin', 'LinkedIn']];

function navLinkClass({ isActive }) {
  return `nav-link min-h-[44px] inline-flex items-center px-3 py-2 text-[15px] font-semibold transition-colors ${
    isActive ? 'text-action-700' : 'text-slate-700 hover:text-ink'
  }`;
}

export default function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, role, signOut } = useAuth();
  const { settings } = useAgencySettings();
  const site = settings?.site ?? {};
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

  // The app starts here. Who is signed in goes on to their own first page.
  useEffect(() => {
    if (isAuthenticated && role && location.pathname === '/' && new URLSearchParams(location.search).get('from') === 'app') navigate(role === 'admin' ? '/admin' : '/customer', { replace: true });
  }, [isAuthenticated, role, location.pathname, location.search, navigate]);

  function scrollToSection(id) {
    setMenuOpen(false);
    if (location.pathname !== '/') {
      navigate(`/#${id}`);
      return;
    }
    const el = document.getElementById(id);
    scrollToElement(el);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F7FB] text-[#0F172A]">
      <header
        className={`sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur transition-shadow ${
          scrolled ? 'shadow-card' : ''
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img src={logo} alt={COMPANY} width="36" height="36" className="h-9 w-9 rounded-lg object-contain" />
            <div className="leading-tight">
              <span className="block font-display text-lg font-bold tracking-tight text-ink">
                {BRAND}
              </span>
              <span className="block text-xs text-slate-600" lang="hi-Latn">{TAGLINE}</span>
            </div>
          </Link>

          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Primary navigation">
            <NavLink to="/" end className={navLinkClass}>Home</NavLink>
            {isRideMateEnabled() ? <NavLink to="/ridemate" className={navLinkClass}>RideMate</NavLink> : (<button
              type="button"
              onClick={() => scrollToSection('ridemate-promo')}
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 text-[15px] font-semibold text-slate-700 hover:text-ink"
            >
              RideMate
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-action-700">
                Coming Soon
              </span>
            </button>)}
            <NavLink to="/services" className={navLinkClass}>Services</NavLink>
            <a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-[15px] font-semibold text-slate-700 hover:text-ink">
              <TrainFront className="h-4 w-4" aria-hidden="true" /> Live Train Status
            </a>
            <NavLink to="/offers" className={navLinkClass}>Offers</NavLink>
            <NavLink to="/about" className={navLinkClass}>About Us</NavLink>
            <NavLink to="/contact" className={navLinkClass}>Contact Us</NavLink>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="inline-flex min-h-[44px] items-center px-3 py-2 text-[15px] font-semibold text-slate-700 hover:text-ink"
            >
              How It Works
            </button>
          </nav>

          <div className="hidden items-center gap-2.5 xl:flex">
            {isAuthenticated ? (
              <>
                <Link
                  to={role === 'admin' ? '/admin' : '/customer'}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
                >
                  Dashboard
                </Link>
                <Link
                  to={role === 'admin' ? '/admin/settings' : '/customer/profile'}
                  className="inline-flex min-h-[44px] items-center rounded-lg px-3 py-2 text-[15px] font-semibold text-slate-700 hover:text-ink"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-soft"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center rounded-lg px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-100"
                >
                  Login
                </Link>
                <Link
                  to="/#booking-panel"
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-action-700 px-4 py-2 text-sm font-bold text-white hover:bg-action-800"
                >
                  {isRideMateEnabled() ? 'Find a ride' : 'Book Now'}
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E2E8F0] text-ink xl:hidden"
          >
            {menuOpen ? <X className="pop h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen ? (
          <div className="menu-drop border-t border-[#E2E8F0] bg-white px-4 py-4 xl:hidden">
            <div className="flex flex-col gap-1">
              <NavLink to="/" end className={navLinkClass}>Home</NavLink>
              {isRideMateEnabled() ? <NavLink to="/ridemate" className={navLinkClass}>RideMate</NavLink> : (<button
                type="button"
                onClick={() => scrollToSection('ridemate-promo')}
                className="flex min-h-[44px] items-center justify-between px-3 py-2 text-left text-[15px] font-semibold text-slate-700"
              >
                <span>RideMate</span>
                <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-action-700">Coming Soon</span>
              </button>)}
              <NavLink to="/services" className={navLinkClass}>Services</NavLink>
              <a href="/live-train-status" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="inline-flex min-h-[44px] items-center gap-2 px-3 text-[15px] font-semibold text-slate-700">
                <TrainFront className="h-4 w-4" aria-hidden="true" /> Live Train Status
              </a>
              <NavLink to="/offers" className={navLinkClass}>Offers</NavLink>
              <NavLink to="/about" className={navLinkClass}>About Us</NavLink>
              <NavLink to="/contact" className={navLinkClass}>Contact Us</NavLink>
              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className="min-h-[44px] px-3 py-2 text-left text-[15px] font-semibold text-slate-700"
              >
                How It Works
              </button>
              <div className="mt-3 flex gap-2 border-t border-[#E2E8F0] pt-3">
                {isAuthenticated ? (
                  <>
                    <Link to={role === 'admin' ? '/admin' : '/customer'} className="flex-1 rounded-lg border border-[#E2E8F0] py-2.5 text-center text-sm font-semibold text-ink">Dashboard</Link>
                    <button type="button" onClick={signOut} className="flex-1 rounded-lg bg-ink py-2.5 text-sm font-semibold text-white">Logout</button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="flex-1 rounded-lg border border-[#E2E8F0] py-2.5 text-center text-sm font-semibold text-ink">Login</Link>
                    <Link to="/#booking-panel" className="flex-1 rounded-lg bg-action-700 py-2.5 text-center text-sm font-bold text-white">{isRideMateEnabled() ? 'Find a ride' : 'Book Now'}</Link>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Suspense fallback={<div className="min-h-[70vh]"><LoadingState label="Loading..." /></div>}><Outlet /></Suspense>
      </main>

      <footer className="on-dark bg-ink text-slate-300">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-14 sm:px-6 lg:grid-cols-4">
          <div className="col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2.5">
              <img src={logo} alt={COMPANY} className="h-9 w-9 rounded-lg bg-white p-0.5 object-contain" />
              <span className="font-display text-lg font-bold text-white">{COMPANY}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Shared bike and car rides for every day, and personal help with train and flight tickets.
            </p>
            {SOCIAL.some(([k]) => site[k]) ? <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">{SOCIAL.filter(([k]) => site[k]).map(([k, name]) => <li key={k}><a href={site[k]} target="_blank" rel="noopener noreferrer" className="hover:text-white">{name}</a></li>)}</ul> : null}
          </div>

          <div className="web-only">
            <h3 className="text-base font-semibold text-white">Services</h3>
            <ul className="mt-4 space-y-3 text-sm">
              <li>{isRideMateEnabled() ? <Link to="/ridemate" className="hover:text-white">RideMate</Link> : (<button type="button" onClick={() => scrollToSection('ridemate-promo')} className="hover:text-white">RideMate (Coming Soon)</button>)}</li>
              <li><Link to="/services" className="hover:text-white">Train Tickets</Link></li>
              <li><Link to="/services" className="hover:text-white">Flight Tickets</Link></li>
              <li><Link to="/bus" className="hover:text-white">Bus Tickets{settings?.busEnabled === true ? '' : ' (coming soon)'}</Link></li>
              <li><button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-white">How It Works</button></li>
            </ul>
          </div>

          <div className="web-only">
            <h3 className="text-base font-semibold text-white">Quick Links</h3>
            <ul className="mt-4 space-y-3 text-sm">
              <li><Link to="/" className="hover:text-white">Home</Link></li>
              <li><Link to="/services" className="hover:text-white">Services</Link></li>
              <li><a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="hover:text-white">Live Train Status</a></li>
              <li><Link to="/offers" className="hover:text-white">Offers</Link></li>
              <li><Link to="/about" className="hover:text-white">About Us</Link></li>
              <li><Link to="/register" className="hover:text-white">Create account</Link></li>
              <li><Link to="/customer/bookings" className="hover:text-white">My Trips</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
              <li><button type="button" onClick={() => scrollToSection('faq')} className="hover:text-white">FAQ</button></li>
            </ul>
          </div>

          <div className="col-span-2 lg:col-span-1">
            <h3 className="text-base font-semibold text-white">Support &amp; Policies</h3>
            <ul className="mt-4 space-y-3 text-sm">
              {settings?.email?.trim() ? <li><a href={`mailto:${settings.email.trim()}`} className="hover:text-white">{settings.email.trim()}</a></li> : null}
              {settings?.phone?.trim() ? <li><a href={`tel:${settings.phone.trim().replace(/\s+/g, '')}`} className="hover:text-white">{settings.phone.trim()}</a></li> : null}
              {site.whatsapp ? <li><a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a></li> : null}
              {site.hours ? <li className="text-slate-400">{site.hours}</li> : null}
              {settings?.address?.trim() ? <li className="text-slate-400">{settings.address.trim()}</li> : null}
              <li><Link to="/terms" className="hover:text-white">Terms and Conditions</Link></li>
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/refund-policy" className="hover:text-white">Refund and Cancellation Policy</Link></li>
              <li><Link to="/delete-account" className="hover:text-white">Delete your account</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-center text-sm text-slate-400">
          &copy; {new Date().getFullYear()} {COMPANY}. All rights reserved. &middot; Built by Kumar Priyanshu &amp; Ashu Kumar
        </div>
      </footer>
      <BottomNav outside />
      <SiteNotice low />
    </div>
  );
}
