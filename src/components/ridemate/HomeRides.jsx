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
      <p className="mb-6 mt-3 max-w-xl text-slate-600 sm:text-lg">To college, to the office or home for the weekend. The driver pays a share too, so nobody earns from it.</p>
      <JourneyShow />
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="card-surface p-6 sm:p-8">
          <h3 className="home-h2">How a shared ride works</h3>
          <ol className="v-steps mt-6">{STEPS.map(([title, text], i) => <li key={title}><span aria-hidden="true" className="v-step-n">{i + 1}</span><span><span className="block text-[17px] font-bold text-ink">{title}</span><span className="mt-0.5 block text-slate-600">{text}</span></span></li>)}</ol>
        </div>
        <div className="v-night on-dark p-6 sm:p-8">
          <h3 className="home-h2 !text-white">Before you get in</h3>
          <ul className="mt-6 space-y-5">{SAFE.map(([Icon, title, text]) => <li key={title} className="flex gap-4"><span className="v-night-icon"><Icon className="h-5 w-5" aria-hidden="true" /></span><span><span className="block text-[17px] font-bold text-white">{title}</span><span className="mt-0.5 block text-slate-300">{text}</span></span></li>)}</ul>
          <p className="mt-6 border-t border-white/10 pt-4 text-sm text-slate-300">Checks lower the risk, they do not remove it. In danger, call 112. <Link to="/ridemate" className="font-bold text-glow underline underline-offset-4">More about RideMate</Link></p>
        </div>
      </div>
    </section>
  );
}
