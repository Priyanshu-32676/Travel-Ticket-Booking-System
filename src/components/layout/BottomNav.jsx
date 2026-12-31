import { NavLink } from 'react-router-dom';
import { BadgePercent, Car, CircleUserRound, Home, Luggage } from 'lucide-react';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';

const ITEMS = [
  { to: '/customer', end: true, label: 'Home', icon: Home }, { to: '/customer/ridemate', label: 'RideMate', icon: Car, ride: true }, { to: '/customer/bookings', label: 'My trips', icon: Luggage }, { to: '/customer/offers', label: 'Offers', icon: BadgePercent },
  { to: '/customer/profile', label: 'Profile', icon: CircleUserRound },
];
// The five places of the customer area, at the bottom of a phone.
export default function BottomNav() {
  return (
    <nav aria-label="Main places" className="badge-room rm-safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white lg:hidden">
      <ul className="mx-auto flex max-w-xl">
        {ITEMS.filter((i) => !i.ride || isRideMateEnabled()).map((i) => (
          <li key={i.to} className="flex-1"><NavLink to={i.to} end={i.end} className={({ isActive }) => `bottom-tab ${isActive ? 'text-action-700' : 'text-slate-600'}`}><i.icon className="h-5 w-5" aria-hidden="true" />{i.label}</NavLink></li>
        ))}
      </ul>
    </nav>
  );
}
