import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, GraduationCap, MapPinned } from 'lucide-react';
import { RoadScene } from '../layout/BusScene';
import Vehicle from '../art/Vehicles';

const P = '/customer/ridemate';
// Examples of a way, not real rides: no names, no times and no prices.
const WAYS = [
  { id: 'college', icon: GraduationCap, label: 'To college', vehicle: 'bike', sky: 'sky-morning', stops: ['Your street', 'A friend gets on', 'Campus gate'], title: 'Same road, same time', text: 'Share the way with people who already go there. On a bike, both wear a helmet.', action: 'Find a ride', to: `${P}/find` },
  { id: 'office', icon: Briefcase, label: 'To the office', vehicle: 'car', sky: '', stops: ['Home', 'Two people join', 'Office'], title: 'Offer it once, drive it all week', text: 'Enter your daily way one time and repeat it on the days you choose.', action: 'Offer a ride', to: `${P}/offer` },
  { id: 'cities', icon: MapPinned, label: 'Between cities', vehicle: 'car', sky: 'sky-night', stops: ['Your town', 'Meet on the way', 'Next city'], title: 'Going home for the weekend?', text: 'Tell drivers where and when you want to go. Who drives that way can invite you.', action: 'Request a ride', to: `${P}/request` },
];

// The visitor picks a way and sees it drive.
export default function JourneyShow() {
  const [id, setId] = useState('college');
  const way = WAYS.find((w) => w.id === id);
  return (
    <div className="on-dark grid overflow-hidden rounded-3xl bg-hero text-white lg:grid-cols-12">
      <div className="flex flex-col p-5 sm:p-8 lg:order-2 lg:col-span-5">
        <div role="group" aria-label="Choose a way" className="rm-scroll -mx-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:px-0 lg:flex-wrap">
          {WAYS.map((w) => (
            <button key={w.id} type="button" aria-pressed={w.id === id} onClick={() => setId(w.id)} className={`press inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${w.id === id ? 'border-glow bg-glow text-ink' : 'border-white/25 text-white hover:bg-snow/10'}`}>
              <w.icon className="h-4 w-4" aria-hidden="true" />{w.label}
            </button>
          ))}
        </div>
        <div key={id} className="motion-enter mt-7 lg:my-auto lg:py-6" aria-live="polite">
          <h3 className="font-display text-2xl font-bold sm:text-3xl">{way.title}</h3>
          <p className="mt-3 max-w-md leading-relaxed text-slate-300">{way.text}</p>
        </div>
        <Link to={way.to} className="btn-glow mt-6 self-start">{way.action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      <div className="relative min-h-[250px] sm:min-h-[340px] lg:col-span-7 lg:min-h-[420px]">
        <RoadScene className={`scene-fill ${way.sky}`}><span key={id} className={`scene-ride scene-ride-${way.vehicle}`}><Vehicle type={way.vehicle} className="h-auto w-full" /></span></RoadScene>
        <ol key={id} className="way" aria-label={`The way: ${way.stops.join(', ')}`}>
          <li aria-hidden="true" className="way-run"><span /></li>
          {way.stops.map((s) => <li key={s} className="way-stop"><span aria-hidden="true" className="way-dot" />{s}</li>)}
        </ol>
      </div>
    </div>
  );
}
