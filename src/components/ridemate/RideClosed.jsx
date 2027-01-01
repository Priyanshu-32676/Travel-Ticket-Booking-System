import { BadgeCheck, CalendarClock } from 'lucide-react';
import { Button } from './ui';

// Shown in place of search, booking and publishing while rides are switched off.
const PAUSED = {
  maintenance: ['RideMate is paused for maintenance', 'We are working on RideMate. Please come back a little later. Your bookings are kept.'],
  publishing: ['New rides are paused', 'You cannot publish a ride at the moment. Your published rides and bookings go on as planned.'],
  requests: ['Ride requests are paused', 'You cannot send a new request at the moment. You can still look for a ride and ask for a seat.'],
};
export default function RideClosed({ driver = false, paused = '' }) {
  const [title, text] = PAUSED[paused] ?? ['Rides are not open yet', 'We are finishing the safety and legal checks for each state. Nothing you do here can create a ride until then, so please do not travel with anyone on the basis of this page.'];
  if (paused) return <section className="rm-card mx-auto max-w-2xl p-6 sm:p-8"><h1 className="font-display text-2xl font-bold text-ink">{title}</h1><p className="mt-2 text-slate-700">{text}</p><div className="mt-5 flex flex-wrap gap-3"><Button to="/customer/ridemate/rides">My trips</Button>{paused === 'requests' ? <Button variant="secondary" to="/customer/ridemate/find">Find a ride</Button> : null}</div></section>;
  return (
    <section className="rm-card mx-auto max-w-2xl overflow-hidden">
      <div className="on-dark bg-hero px-6 py-8 text-white sm:px-8">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-snow/10"><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
        <h1 className="mt-4 font-display text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-slate-200">{text}</p>
      </div>
      <div className="space-y-4 px-6 py-6 sm:px-8">
        <h2 className="rm-h2">Get ready now</h2>
        <ul className="space-y-3 text-sm text-slate-700">
          {(driver ? ['Upload your identity proof and driving licence.', 'Add your vehicle with its registration certificate and insurance.', 'We tell you here when your state opens.']
            : ['Upload your identity proof. It must be approved before your first ride.', 'Save the places you travel to often.', 'We tell you here when your state opens.']).map((t) => (
            <li key={t} className="flex gap-2.5"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{t}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button to="/customer/ridemate/verification">Check my verification</Button>
          <Button to={driver ? '/customer/ridemate/vehicles' : '/customer/ridemate/account'} variant="secondary">{driver ? 'My vehicles' : 'My saved places'}</Button>
        </div>
      </div>
    </section>
  );
}
