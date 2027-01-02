import { AskHost } from '../ridemate/ui';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AppHeader from './AppHeader';
import Backdrop from '../look/Backdrop';
import BottomNav from './BottomNav';
import PullRefresh from './PullRefresh';
import { hasPlaces, placeAbove } from './places';
import { ShellContext } from './shell';
import InactivityWarningBanner from '../common/InactivityWarningBanner';
import { listNotifications } from '../../services/notificationService';
import { getRideCounts } from '../../services/rideBookingService';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';

const R = '/customer/ridemate';
// Lists that a pull from the top loads again. Forms are not among them: what somebody typed must stay.
const LISTS = /^\/customer(\/(bookings|offers|tickets|payments|refunds|history|notifications|profile))?\/?$/;

// The frame around everything behind the sign-in. It stays in place while one moves between tickets and shared rides.
export default function CustomerLayout() {
  const { pathname } = useLocation();
  const inRide = pathname.startsWith(R);
  const places = hasPlaces(pathname);
  const [round, setRound] = useState(0);
  const [unread, setUnread] = useState(0);
  const [ride, setRide] = useState({});
  const asked = useRef(0);

  useEffect(() => {
    let active = true;
    listNotifications().then(({ unreadCount }) => { if (active) setUnread(unreadCount || 0); });
    return () => { active = false; };
  }, [pathname]);
  useEffect(() => { // inside RideMate its own frame asks and hands the numbers up
    if (inRide || !isRideMateEnabled() || Date.now() - asked.current < 60000) return undefined;
    asked.current = Date.now();
    let active = true;
    getRideCounts().then(({ data }) => { if (active && data) setRide(data); }, () => {});
    return () => { active = false; };
  }, [inRide, pathname]);
  const hand = useCallback((counts) => { asked.current = Date.now(); setRide(counts); }, []);
  const shell = useMemo(() => ({ shared: true, unread, ride, setRide: hand }), [unread, ride, hand]);

  return (
    <ShellContext.Provider value={shell}>
      <div className={`shell ${places ? 'has-tabs' : ''} ${placeAbove(pathname) ? 'is-inner' : ''}`}>
        <a href="#main" className="sr-only z-[60] rounded-lg bg-white px-4 py-3 font-semibold text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to main content</a>
        <Backdrop />
        <AppHeader />
        {inRide ? <Outlet /> : (
          <main id="main" tabIndex={-1} className="app-page focus:outline-none">
            <PullRefresh on={LISTS.test(pathname)} onRefresh={() => setRound((n) => n + 1)} />
            <InactivityWarningBanner />
            <div key={pathname} className="page-in"><Fragment key={round}><Outlet /></Fragment></div>
            <AskHost />
          </main>
        )}
        {places ? <BottomNav counts={{ [R]: (ride.messages ?? 0) + (ride.booking_requests ?? 0) }} /> : null}
      </div>
    </ShellContext.Provider>
  );
}
