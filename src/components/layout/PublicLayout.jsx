import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Suspense, useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Hills } from '../look/Scene';
import LoadingState from '../common/LoadingState';
import BottomNav from './BottomNav';
import PublicHeader from './PublicHeader';
import logo from '../../assets/logo-small.webp';
import SiteNotice from '../common/SiteNotice';
import { useAuth } from '../../hooks/useAuth';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { scrollToElement } from '../../utils/scroll';
import { COMPANY } from '../../config/brand';

// A list of the footer. On a phone it opens with a tap, so the page ends sooner.
function FootList({ title, children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="max-sm:border-t max-sm:border-white/10">
      <h2 className="text-base font-semibold text-white max-sm:hidden">{title}</h2>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex min-h-[52px] w-full items-center justify-between text-[15px] font-bold text-white sm:hidden">{title}<ChevronDown className={`h-5 w-5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
      <ul id={id} className={`space-y-3 text-sm max-sm:pb-5 sm:mt-4 ${open ? '' : 'max-sm:hidden'}`}>{children}</ul>
    </div>
  );
}
const SOCIAL = [['app_url', 'Android app'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X'], ['youtube', 'YouTube'], ['linkedin', 'LinkedIn']];

export default function PublicLayout() {
  const { isAuthenticated, role } = useAuth();
  const { settings } = useAgencySettings();
  const site = settings?.site ?? {};
  const location = useLocation();
  const navigate = useNavigate();

  // The app starts here. Who is signed in goes on to their own first page.
  useEffect(() => {
    if (isAuthenticated && role && location.pathname === '/' && new URLSearchParams(location.search).get('from') === 'app') navigate(role === 'admin' ? '/admin' : '/customer', { replace: true });
  }, [isAuthenticated, role, location.pathname, location.search, navigate]);

  function scrollToSection(id) {
    if (location.pathname !== '/') {
      navigate(`/#${id}`);
      return;
    }
    const el = document.getElementById(id);
    scrollToElement(el);
  }

  return (
    <div className="site flex min-h-screen flex-col text-slate-900">
      <PublicHeader />

      <main className="flex-1">
        <Suspense fallback={<div className="min-h-[70vh]"><LoadingState label="Loading..." /></div>}><Outlet /></Suspense>
      </main>

      <footer className="v-foot on-dark text-slate-300">
        <Hills />
        <div className="relative mx-auto grid max-w-[1180px] grid-cols-1 gap-x-6 px-4 py-8 sm:grid-cols-2 sm:gap-y-7 lg:py-12 sm:px-6 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1 max-sm:pb-4">
            <div className="flex items-center gap-2.5">
              <img src={logo} alt={COMPANY} className="logo h-9 w-9 rounded-lg bg-snow p-0.5 object-contain" />
              <span className="v-display text-xl font-extrabold text-white">{COMPANY}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Shared bike and car rides for every day, and personal help with train and flight tickets.
            </p>
            {SOCIAL.some(([k]) => site[k]) ? <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">{SOCIAL.filter(([k]) => site[k]).map(([k, name]) => <li key={k}><a href={site[k]} target="_blank" rel="noopener noreferrer" className="hover:text-white">{name}</a></li>)}</ul> : null}
          </div>

          <div className="web-only">
            <FootList title="Services">
              <li>{isRideMateEnabled() ? <Link to="/ridemate" className="hover:text-white">RideMate</Link> : (<button type="button" onClick={() => scrollToSection('ridemate-promo')} className="inline-block py-1 hover:text-white">RideMate (Coming Soon)</button>)}</li>
              <li><Link to="/services" className="hover:text-white">Train Tickets</Link></li>
              <li><Link to="/services" className="hover:text-white">Flight Tickets</Link></li>
              <li><Link to="/bus" className="hover:text-white">Bus Tickets{settings?.busEnabled === true ? '' : ' (coming soon)'}</Link></li>
              <li><button type="button" onClick={() => scrollToSection('how-it-works')} className="inline-block py-1 hover:text-white">How It Works</button></li>
            </FootList>
          </div>

          <div className="web-only">
            <FootList title="Quick Links">
              <li><Link to="/" className="hover:text-white">Home</Link></li>
              <li><Link to="/services" className="hover:text-white">Services</Link></li>
              <li><a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="hover:text-white">Live Train Status</a></li>
              <li><Link to="/offers" className="hover:text-white">Offers</Link></li>
              <li><Link to="/about" className="hover:text-white">About Us</Link></li>
              <li><Link to="/register" className="hover:text-white">Create account</Link></li>
              <li><Link to="/customer/bookings" className="hover:text-white">My Trips</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
              <li><button type="button" onClick={() => scrollToSection('faq')} className="inline-block py-1 hover:text-white">FAQ</button></li>
            </FootList>
          </div>

          <div className="sm:col-span-2 lg:col-span-1">
            <FootList title="Support &amp; Policies">
              {settings?.email?.trim() ? <li><a href={`mailto:${settings.email.trim()}`} className="hover:text-white">{settings.email.trim()}</a></li> : null}
              {settings?.phone?.trim() ? <li><a href={`tel:${settings.phone.trim().replace(/\s+/g, '')}`} className="hover:text-white">{settings.phone.trim()}</a></li> : null}
              {site.whatsapp ? <li><a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a></li> : null}
              {site.hours ? <li className="text-slate-400">{site.hours}</li> : null}
              {settings?.address?.trim() ? <li className="text-slate-400">{settings.address.trim()}</li> : null}
              <li><Link to="/terms" className="hover:text-white">Terms and Conditions</Link></li>
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/refund-policy" className="hover:text-white">Refund and Cancellation Policy</Link></li>
              <li><Link to="/delete-account" className="hover:text-white">Delete your account</Link></li>
            </FootList>
          </div>
        </div>
        <div className="relative border-t border-white/10 px-4 py-4 text-center text-sm text-slate-400">
          &copy; {new Date().getFullYear()} {COMPANY}. All rights reserved. &middot; Built by Kumar Priyanshu &amp; Ashu Kumar
        </div>
      </footer>
      <BottomNav outside />
      <SiteNotice low />
    </div>
  );
}
