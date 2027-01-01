import { Link } from 'react-router-dom';
import { FileCheck2, KeyRound, PhoneCall } from 'lucide-react';
import JourneyShow from '../home/JourneyShow';

// What exists today. Nothing here promises a number of rides or a price.
const STEPS = [
  ['Search or offer', 'Members on the same way show up.'],
  ['Confirm', 'You see the driver, the vehicle and your share before you book.'],
  ['Meet and ride', 'Check the number plate and say your start code.'],
];
const SAFE = [
  [FileCheck2, 'Papers read by a person', 'The ID of each member. Licence, registration and insurance of each driver.'],
  [PhoneCall, 'Your number stays private', 'You talk in the app.'],
  [KeyRound, 'A start code for each ride', 'It starts only when you say it at the vehicle.'],
];

export default function HomeRides() {
  return (
    <section id="how-it-works" aria-labelledby="everyday" className="home-part">
      <h2 id="everyday" className="display-title">Same way? Share the ride.</h2>
      <p className="mb-5 mt-1.5 max-w-xl text-slate-600 sm:text-lg">To college, to the office or home for the weekend. The driver pays a share too, so nobody earns from it.</p>
      <JourneyShow />
      <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-14">
        <div>
          <h3 className="home-h2">How a shared ride works</h3>
          <ol className="mt-4">{STEPS.map(([title, text], i) => (
            <li key={title} className="road-step relative flex gap-4 pb-5 last:pb-0"><span aria-hidden="true" className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
              <span><span className="block font-bold text-ink">{title}</span><span className="block text-slate-600">{text}</span></span></li>
          ))}</ol>
        </div>
        <div>
          <h3 className="home-h2">Before you get in</h3>
          <ul className="mt-4 space-y-4">{SAFE.map(([Icon, title, text]) => <li key={title} className="flex gap-3.5"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" /><span><span className="block font-bold text-ink">{title}</span><span className="block text-slate-600">{text}</span></span></li>)}</ul>
          <p className="mt-4 text-sm text-slate-600">Checks lower the risk, they do not remove it. In danger, call 112. <Link to="/ridemate" className="font-bold text-action-700 underline underline-offset-4">More about RideMate</Link></p>
        </div>
      </div>
    </section>
  );
}
