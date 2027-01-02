import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, GraduationCap, MapPinned } from 'lucide-react';
import Landscape from '../look/Landscape';

const P = '/customer/ridemate';
// Examples of a way, not real rides: no names, no times and no prices.
const WAYS = [
  { id: 'college', icon: GraduationCap, label: 'To college', vehicle: 'bike', sky: 'morning', stops: ['Your street', 'A friend gets on', 'Campus gate'], title: 'Same road, same time', text: 'Share the way with people who already go there. On a bike, both wear a helmet.', action: 'Find a ride', to: `${P}/find` },
  { id: 'office', icon: Briefcase, label: 'To the office', vehicle: 'car', sky: 'dusk', stops: ['Home', 'Two people join', 'Office'], title: 'Offer it once, drive it all week', text: 'Enter your daily way one time and repeat it on the days you choose.', action: 'Offer a ride', to: `${P}/offer` },
  { id: 'cities', icon: MapPinned, label: 'Between cities', vehicle: 'car', sky: 'night', stops: ['Your town', 'Meet on the way', 'Next city'], title: 'Going home for the weekend?', text: 'Tell drivers where and when you want to go. Who drives that way can invite you.', action: 'Request a ride', to: `${P}/request` },
];

// The visitor picks a way: the hour of the day, the vehicle and the stops change with it. From one edge of the screen to the other.
export default function JourneyShow() {
  const [id, setId] = useState('college');
  const way = WAYS.find((w) => w.id === id);
  return (
    <section className={`hm-ride is-${way.sky}`} aria-labelledby="everyday">
      <Landscape key={id} type={way.vehicle} sky={way.sky} moving />
      <div className="hm-ride-in">
        <div className="hm-ride-head">
          <h2 id="everyday" className="display-title">Same way? Share the ride.</h2>
          <p>The driver pays a share too, so nobody earns from it.</p>
        </div>
        <div className="hm-ride-card">
          <div role="group" aria-label="Choose a way" className="v-show-tabs">
            {WAYS.map((w) => <button key={w.id} type="button" aria-pressed={w.id === id} onClick={() => setId(w.id)}><w.icon className="h-5 w-5 shrink-0" aria-hidden="true" />{w.label}</button>)}
          </div>
          <div key={id} className="motion-enter" aria-live="polite">
            <h3 className="v-show-title">{way.title}</h3>
            <p className="mt-2 leading-relaxed text-slate-600 sm:text-lg">{way.text}</p>
            <ol className="hm-stops" aria-label={`The way: ${way.stops.join(', ')}`}>{way.stops.map((s) => <li key={s}>{s}</li>)}</ol>
          </div>
          <Link to={way.to} className="btn-primary min-h-[54px] w-full">{way.action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}
