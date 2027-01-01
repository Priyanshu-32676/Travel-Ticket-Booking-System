import { NavLink } from 'react-router-dom';
import { Car, CircleUserRound, Home, Luggage } from 'lucide-react';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';

const ITEMS = [
  { to: '/customer', end: true, label: 'Home', icon: Home }, { to: '/customer/ridemate', label: 'Rides', icon: Car, ride: true }, { to: '/customer/bookings', label: 'My trips', icon: Luggage }, 
  { to: '/customer/profile', label: 'Profile', icon: CircleUserRound },
];
// The places of the customer area, at the bottom of a phone.
// outside: on the public pages, only in the installed app.
export default function BottomNav({ outside = false }) {
  return (
    <nav aria-label="Main places" className={`${outside ? 'app-only ' : ''}badge-room rm-safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white lg:hidden`}>
      <ul className="mx-auto flex max-w-xl">
        {ITEMS.filter((i) => !i.ride || isRideMateEnabled()).map((i) => (
          <li key={i.to} className="flex-1"><NavLink to={outside && i.end ? '/' : i.to} end={i.end} className={({ isActive }) => `bottom-tab ${isActive ? 'text-action-700' : 'text-slate-600'}`}><span className="tab-pill"><i.icon className="h-5 w-5" aria-hidden="true" /></span>{i.label}</NavLink></li>
        ))}
      </ul>
    </nav>
  );
}
