import { Link } from 'react-router-dom';
import { ArrowRight, FileCheck2, KeyRound, PhoneCall } from 'lucide-react';
import Vehicle from '../art/Vehicles';
import Reveal from '../common/Reveal';
import JourneyShow from '../home/JourneyShow';

const P = '/customer/ridemate';
const FIND = `${P}/find`;
// Each card says what exists today. Nothing here promises a number of rides or a price.
const USES = [
  { art: 'bike', title: 'Bike pooling', text: 'One passenger, two helmets. Quick through the city.', action: 'Find a bike ride', state: { vehicle: 'motorcycle' } },
  { art: 'car', title: 'Car pooling', text: 'Fill the empty seats and share the fuel cost.', action: 'Find a car ride', state: { vehicle: 'car' } },
];
const WHY = [
  ['Split the cost', 'Everyone in the vehicle pays a share of the fuel. The driver pays one too, and nobody drives for profit.'],
  ['Fill empty seats', 'People who go the same way take one vehicle instead of three.'],
  ['Know who you ride with', 'You see the driver, the vehicle and your share before you book.'],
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
      <section aria-labelledby="everyday" className="later mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-24">
        <h2 id="everyday" className="display-title">For the way you go every day</h2>
        <p className="mb-8 mt-3 max-w-xl text-lg leading-relaxed text-slate-600">College, office or the next city: pick a way and see how it works.</p>
        <Reveal><JourneyShow /></Reveal>
        <ul className="mt-5 grid gap-4 md:grid-cols-2 md:gap-5">
          {USES.map((u, i) => (
            <Reveal as="li" key={u.title} order={i}>
              <Link to={FIND} state={u.state} className={`art-card card-lift service group ${u.art === 'bike' ? 'bg-sky-100' : 'bg-orange-100'}`}>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-2xl font-bold text-ink">{u.title}</span>
                  <span className="mt-1.5 block leading-relaxed text-slate-700">{u.text}</span>
                  <span className="mt-4 inline-flex items-center gap-1.5 font-semibold text-action-800">{u.action}<ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" /></span>
                </span>
                <Vehicle type={u.art} className={`go-${u.art} w-32 shrink-0 self-end sm:w-48`} />
              </Link>
            </Reveal>
          ))}
        </ul>
      </section>

      <section aria-labelledby="why-share" className="later mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          <h2 id="why-share" className="display-title lg:col-span-4">Why share<span className="lg:block"> the way?</span></h2>
          <dl className="grid gap-x-8 sm:grid-cols-3 lg:col-span-8">
            {WHY.map(([title, text], i) => (
              <Reveal key={title} order={i} className="border-t-2 border-ink pb-7 pt-4"><dt className="font-display text-xl font-semibold text-ink">{title}</dt><dd className="mt-2 leading-relaxed text-slate-600">{text}</dd></Reveal>
            ))}
          </dl>
        </div>
      </section>

      <section id="how-it-works" className="later mx-auto max-w-7xl scroll-mt-20 px-4 pt-10 sm:px-6 sm:pt-16">
        <div className="grid gap-10 rounded-3xl border border-slate-200 bg-white p-6 sm:p-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="display-title">How a shared ride works</h2>
            <ol className="mt-8">
              {STEPS.map(([title, text], i) => (
                <Reveal as="li" key={title} className="road-step relative flex gap-4 pb-8 last:pb-0">
                  <span aria-hidden="true" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink font-display text-lg font-bold text-white">{i + 1}</span>
                  <span><h3 className="text-xl font-semibold text-ink">{title}</h3><span className="mt-1 block leading-relaxed text-slate-600">{text}</span></span>
                </Reveal>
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
