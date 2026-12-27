import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import logoImg from '../../assets/logo.png';
import { useAuth } from '../../hooks/useAuth';
import { useAgencySettings } from '../../hooks/useAgencySettings';

function navLinkClass({ isActive }) {
  return `rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-white text-brand-900 shadow-sm'
      : 'text-slate-800 hover:bg-white/70 hover:text-brand-900'
  }`;
}

export default function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { isAuthenticated, role, signOut } = useAuth();
  const { settings } = useAgencySettings();

  const isScenePage = ['/', '/services', '/contact'].includes(location.pathname);
  const dashboardPath = role === 'admin' ? '/admin' : '/customer';
  const hasTerms = Boolean(settings?.termsText);
  const hasPrivacy = Boolean(settings?.privacyText);
  const hasRefund = Boolean(settings?.refundText);
  const hasAnyPolicy = hasTerms || hasPrivacy || hasRefund;
  const year = new Date().getFullYear();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header className="border-b border-[#bae6fd] bg-[#e6f4fb]">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <img
              src={logoImg}
              alt="YatraSetu Travels"
              width={44}
              height={44}
              className="h-10 w-10 shrink-0 object-contain sm:h-11 sm:w-11"
            />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-slate-900 sm:text-base">
                YatraSetu Travels
              </span>
              <span className="hidden truncate text-[11px] font-medium text-slate-700 sm:block">
                Connecting You to Every Destination
              </span>
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/services" className={navLinkClass}>
              Services
            </NavLink>
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            {isAuthenticated ? (
              <>
                <Link to={dashboardPath} className="btn-secondary">
                  Dashboard
                </Link>
                <button type="button" onClick={signOut} className="btn-brand">
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  Login
                </Link>
                <Link to="/register" className="btn-primary">
                  Register
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-[#bae6fd] bg-white/80 text-slate-800 hover:bg-white md:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {mobileOpen ? (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile"
            className="border-t border-[#bae6fd] bg-[#e6f4fb] px-4 py-4 md:hidden"
          >
            <p className="mb-3 text-xs font-medium text-slate-700">
              Connecting You to Every Destination
            </p>
            <div className="flex flex-col gap-1">
              <NavLink
                to="/"
                end
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Home
              </NavLink>
              <NavLink
                to="/services"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Services
              </NavLink>
              <NavLink
                to="/contact"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Contact
              </NavLink>
            </div>
            <div className="mt-4 flex flex-col gap-2 border-t border-[#bae6fd] pt-4">
              {isAuthenticated ? (
                <>
                  <Link
                    to={dashboardPath}
                    className="btn-secondary w-full"
                    onClick={() => setMobileOpen(false)}
                  >
                    Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      signOut();
                    }}
                    className="btn-brand w-full"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="btn-secondary w-full"
                    onClick={() => setMobileOpen(false)}
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    className="btn-primary w-full"
                    onClick={() => setMobileOpen(false)}
                  >
                    Register
                  </Link>
                </>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" key={location.pathname} className="animate-page-fade flex-1">
        <Outlet />
      </main>

      {!isScenePage ? (
        <footer className="bg-brand-900 py-5 text-white">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-medium">
                &copy; {year} YatraSetu Travels. All rights reserved.
              </p>
              <p className="text-brand-200">
                Developed by Kumar Priyanshu and Ashu Kumar
              </p>
            </div>

            {hasAnyPolicy ? (
              <div className="flex flex-wrap items-center gap-4 text-brand-100">
                {hasTerms ? (
                  <Link to="/terms" className="hover:text-white">
                    Terms
                  </Link>
                ) : null}
                {hasPrivacy ? (
                  <Link to="/privacy" className="hover:text-white">
                    Privacy
                  </Link>
                ) : null}
                {hasRefund ? (
                  <Link to="/refund-and-cancellation" className="hover:text-white">
                    Refund
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        </footer>
      ) : null}
    </div>
  );
}
