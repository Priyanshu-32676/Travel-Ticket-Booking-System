import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BadgePercent, Car, ChevronRight, Info, LifeBuoy, Menu, Route, Ticket, TrainFront, X } from 'lucide-react';
import logo from '../../assets/logo-small.webp';
import ThemeSwitch from '../common/ThemeSwitch';
import { useAuth } from '../../hooks/useAuth';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { scrollToElement } from '../../utils/scroll';
import { BRAND } from '../../config/brand';

// The one header of every public page, tickets and RideMate alike. from: where to go on after the login.
export default function PublicHeader({ from }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, role, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const after = from ? { from: { pathname: from } } : undefined;
  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.hash]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  function scrollToSection(id) {
    setMenuOpen(false);
    if (location.pathname !== '/') navigate(`/#${id}`); else scrollToElement(document.getElementById(id));
  }
  const rides = isRideMateEnabled();
  const home = role === 'admin' ? '/admin' : '/customer';
  const soon = <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-action-700">Coming Soon</span>;
  const links = [
    rides ? { to: '/ridemate', label: 'RideMate', icon: Car } : { section: 'ridemate-promo', label: 'RideMate', icon: Car, badge: soon },
    { to: '/services', label: 'Tickets', icon: Ticket }, { href: '/live-train-status', label: 'Live Train Status', icon: TrainFront }, { to: '/offers', label: 'Offers', icon: BadgePercent }, { to: '/contact', label: 'Help', icon: LifeBuoy },
  ];
  const more = [{ section: 'how-it-works', label: 'How It Works', icon: Route }, { to: '/about', label: 'About Us', icon: Info }];
  const item = (l, row) => {
    const body = <>{row ? <l.icon className="h-5 w-5 text-slate-500" aria-hidden="true" /> : null}<span className={row ? 'flex-1' : ''}>{l.label}</span>{l.badge ?? null}{row ? <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" /> : null}</>;
    const look = row ? 'list-row' : 'nav-link inline-flex min-h-[44px] items-center gap-1.5 px-3 text-[15px] font-semibold text-slate-700 hover:text-ink';
    if (l.href) return <a href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className={look}>{body}</a>;
    if (l.section) return <button type="button" onClick={() => scrollToSection(l.section)} className={look}>{body}</button>;
    return <NavLink to={l.to} className={row ? look : ({ isActive }) => `${look} ${isActive ? 'active !text-ink' : ''}`}>{body}</NavLink>;
  };

  return (
    <header className={`sticky top-0 z-40 border-b bg-white transition-shadow ${scrolled ? 'border-transparent shadow-card' : 'border-slate-200/80'}`}>
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6 lg:h-16">
        <Link to="/" className="mr-auto flex items-center gap-2.5 lg:mr-5"><img src={logo} alt="" width="36" height="36" className="logo h-9 w-9 rounded-lg object-contain" /><span className="font-display text-[19px] font-extrabold tracking-tight text-ink">{BRAND}</span></Link>
        <nav className="mr-auto hidden items-center lg:flex" aria-label="Primary navigation">{links.map((l) => <span key={l.label} className="contents">{item(l)}</span>)}</nav>
        <ThemeSwitch className="mr-2 w-32 max-lg:hidden" />
        {isAuthenticated ? <Link to={home} className="btn-primary min-h-[40px] px-4 py-2 text-sm">{role === 'admin' ? 'Dashboard' : 'My account'}</Link> : (
          <><Link to="/login" state={after} className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-bold text-ink hover:bg-slate-100">Login</Link><Link to="/register" className="btn-primary hidden min-h-[40px] px-4 py-2 text-sm lg:inline-flex">Create account</Link></>
        )}
        <button type="button" aria-label="Toggle navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-slate-100 lg:hidden">{menuOpen ? <X className="pop h-6 w-6" /> : <Menu className="h-6 w-6" />}</button>
      </div>
      {menuOpen ? (
        <div className="menu-drop absolute inset-x-0 top-full max-h-[calc(100dvh-56px)] overflow-y-auto border-t border-slate-100 bg-white px-4 pb-6 pt-2 shadow-lift lg:hidden">
          <ul className="-mx-4 divide-y divide-slate-100">{[...links, ...more].map((l) => <li key={l.label}>{item(l, true)}</li>)}</ul>
          <ThemeSwitch names className="mt-4" />
          <div className="mt-4 grid grid-cols-2 gap-3">{isAuthenticated
            ? <><Link to={home} className="btn-primary">{role === 'admin' ? 'Dashboard' : 'My account'}</Link><button type="button" onClick={signOut} className="btn-secondary">Logout</button></>
            : <><Link to="/login" state={after} className="btn-secondary">Login</Link><Link to="/register" className="btn-primary">Create account</Link></>}</div>
        </div>
      ) : null}
    </header>
  );
}
