import { CalendarClock, CloudOff } from 'lucide-react';
import { Button, Empty } from './ui';
import { BRAND } from '../../config/brand';

export default function RideUnavailable({ registrationOnly = false }) {
  if (registrationOnly) return <div className="mx-auto max-w-xl"><Empty icon={CalendarClock} title="RideMate registration is open" text="Ride posting and matching are paused while verification is set up." action={<><Button to="/customer/ridemate/join">Join RideMate</Button><Button variant="secondary" to="/customer/ridemate/verification">Check verification</Button></>} /></div>;
  return <div className="mx-auto max-w-xl px-4 py-16"><Empty icon={CloudOff} title="RideMate is Currently Unavailable" text="RideMate is not switched on here yet. Trains, buses and flights work as usual." action={<Button to="/">Back to {BRAND}</Button>} /></div>;
}
