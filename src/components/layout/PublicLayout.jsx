import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, Ticket, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useAgencySettings } from '../../hooks/useAgencySettings';

function navLinkClass({ isActive }) {
  return `rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-brand-50 text-brand-800'
      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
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

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header className="border-b border-slate-200 bg-white">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-left font-semibold text-brand-900"
          >
            {settings?.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Tatkal & Normal Ticket Booking"
                className="h-8 w-8 rounded object-contain"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-800 text-white">
                <Ticket className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <span className="text-sm sm:text-base">
              Tatkal &amp; Normal Ticket Booking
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
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden"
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
            className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
          >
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
            <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4">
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
        <footer className="border-t border-slate-200 bg-white py-6">
          <div className="container-page flex flex-wrap items-center justify-between gap-4 text-sm text-slate-600">
            <p className="font-medium text-slate-800">
              Tatkal &amp; Normal Ticket Booking
            </p>

            {hasAnyPolicy ? (
              <div className="flex flex-wrap items-center gap-4">
                {hasTerms ? (
                  <Link to="/terms" className="hover:text-brand-800">
                    Terms
                  </Link>
                ) : null}
                {hasPrivacy ? (
                  <Link to="/privacy" className="hover:text-brand-800">
                    Privacy
                  </Link>
                ) : null}
                {hasRefund ? (
                  <Link to="/refund-and-cancellation" className="hover:text-brand-800">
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
