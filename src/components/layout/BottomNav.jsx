import { Link, useLocation } from 'react-router-dom';
import { PLACES, placeOf } from './places';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { buzz } from '../../utils/haptics';

// The four places at the bottom of a phone, the same in the ticket part and in RideMate. The mark slides to the place that is open.
// outside: on the public pages, only in the installed app. counts: { '/customer/ridemate': 2 }
export default function BottomNav({ outside = false, counts = {} }) {
  const { pathname } = useLocation();
  const items = PLACES.filter((i) => !i.ride || isRideMateEnabled());
  const open = outside ? (pathname === '/' ? '/customer' : pathname.startsWith('/ridemate') ? '/customer/ridemate' : '') : placeOf(pathname);
  const at = items.findIndex((i) => i.to === open);
  return (
    <nav aria-label="Main places" className={`${outside ? 'app-only ' : ''}tabs badge-room rm-safe-bottom md:hidden`} style={{ '--n': items.length, '--at': Math.max(at, 0) }}>
      {at < 0 ? null : <span aria-hidden="true" className="tabs-mark" />}
      <ul className="mx-auto flex max-w-xl">
        {items.map((i) => {
          const on = i.to === open; const n = counts[i.to];
          return (
            <li key={i.to} className="min-w-0 flex-1">
              <Link to={outside && i.to === '/customer' ? '/' : i.to} onClick={() => buzz()} aria-current={on ? 'page' : undefined} className="tab">
                <span className="relative"><i.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 1.9} aria-hidden="true" />{n ? <span className="tab-count">{n > 9 ? '9+' : n}<span className="sr-only"> new</span></span> : null}</span>
                <span>{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
