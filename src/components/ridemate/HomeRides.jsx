import { Link } from 'react-router-dom';
import { ArrowRight, Bike, CalendarSync, Car, FileCheck2, GraduationCap, KeyRound, PhoneCall, Route } from 'lucide-react';
import Reveal from '../common/Reveal';

const P = '/customer/ridemate';
const FIND = `${P}/find`;
// Each card says what exists today. Nothing here promises a number of rides or a price.
const USES = [
  { icon: GraduationCap, title: 'College and office, every day', text: 'Same road, same time? Share the way with people who already go there.', action: 'Find a ride', to: FIND, wide: true },
  { icon: CalendarSync, title: 'Rides that repeat', text: 'Offer your ride once, then repeat it on the days you choose.', action: 'Offer a ride', to: `${P}/offer`, wide: true },
  { icon: Bike, title: 'Bike pooling', text: 'One passenger, two helmets. Quick through the city.', action: 'Find a bike ride', to: FIND, state: { vehicle: 'motorcycle' } },
  { icon: Car, title: 'Car pooling', text: 'Fill the empty seats and share the fuel cost.', action: 'Find a car ride', to: FIND, state: { vehicle: 'car' } },
  { icon: Route, title: 'Between cities', text: 'Going home or away? Ride along with someone on your route.', action: 'Request a ride', to: `${P}/request` },
];
const STEPS = [
  ['Search or offer', 'Enter where, where to and when. Members on the same way show up.'],
  ['Confirm', 'See the driver, the vehicle and your share of the cost before you book.'],
  ['Meet and ride', 'Check the number plate and say your start code. Share the trip with someone you trust.'],
];
const SAFE = [
  [FileCheck2, 'Papers read by a person', 'One identity document of each member, and licence, registration and insurance of each driver.'],
  [PhoneCall, 'Your number stays private', 'You talk in the app.'],
  [KeyRound, 'A start code for each ride', 'The ride starts only when you say it at the vehicle.'],
];

export default function HomeRides() {
  return (
    <>
      <section aria-labelledby="everyday" className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 sm:pt-28">
        <h2 id="everyday" className="display-title">For the way you go every day</h2>
        <p className="mb-9 mt-3 max-w-xl text-lg leading-relaxed text-slate-600">Share a bike or a car with people going your way. The driver pays a part too, and nobody drives for profit.</p>
        <ul className="grid gap-5 md:grid-cols-6">
          {USES.map((u, i) => (
            <Reveal as="li" key={u.title} order={i < 2 ? i : i - 2} className={u.wide ? 'md:col-span-3' : 'md:col-span-2'}>
              <Link to={u.to} state={u.state} className={`card-lift service group flex h-full flex-col rounded-3xl p-6 sm:p-7 ${i === 0 ? 'service-ink on-dark text-white' : i === 1 ? 'service-glow' : 'border border-slate-200 bg-white shadow-card'}`}>
                <span className={i === 0 ? 'icon-tile bg-white/10' : i === 1 ? 'icon-tile bg-white/60 text-ink' : 'icon-tile'}><u.icon className="h-6 w-6" aria-hidden="true" /></span>
                <span className={`mt-6 block font-display font-bold ${u.wide ? 'text-2xl sm:text-3xl' : 'text-2xl text-ink'}`}>{u.title}</span>
                <span className={`mt-2 block leading-relaxed ${i === 0 ? 'text-slate-300' : i === 1 ? 'text-ink' : 'text-slate-600'}`}>{u.text}</span>
                <span className={`mt-auto flex items-center gap-1.5 pt-5 font-semibold ${i === 0 ? 'text-glow' : i === 1 ? 'text-ink' : 'text-action-700'}`}>{u.action}<ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" /></span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-20 sm:px-6 sm:pt-24">
        <div className="grid gap-10 rounded-3xl border border-slate-200 bg-white p-6 sm:p-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="display-title">How a shared ride works</h2>
            <ol className="mt-8 space-y-7">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink font-display text-lg font-bold text-white">{i + 1}</span>
                  <span><h3 className="text-xl font-semibold text-ink">{title}</h3><span className="mt-1 block leading-relaxed text-slate-600">{text}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl bg-slate-50 p-6 lg:col-span-5">
            <h3 className="text-xl font-semibold text-ink">Before you get in</h3>
            <ul className="mt-5 space-y-5">
              {SAFE.map(([Icon, title, text]) => (
                <li key={title} className="flex gap-3"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" /><span><span className="block font-semibold text-ink">{title}</span><span className="block text-slate-600">{text}</span></span></li>
              ))}
            </ul>
            <p className="mt-5 text-sm text-slate-600">Checks lower the risk, they do not remove it. In danger, call 112.</p>
            <Link to="/ridemate" className="btn-secondary mt-5">More about RideMate</Link>
          </div>
        </div>
      </section>
    </>
  );
}
