import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Landscape from './Landscape';
import { formatClock, formatDay, isTwoWheeler } from '../../utils/rideFormat';

// The light outside at the hour of the ride, in India.
export const skyAt = (iso) => {
  const hour = iso ? Number(new Date(iso).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })) : 9;
  return hour >= 6 && hour < 17 ? 'morning' : hour >= 17 && hour < 19 ? 'dusk' : 'night';
};

// The top of a page about one ride: when it leaves, in large figures, and the vehicle on its road at that time of day.
export default function JourneyHead({ at, text, back, status, vehicle }) {
  const sky = skyAt(at);
  return (
    <div className={`v-scene is-journey is-${sky}`}>
      <Landscape type={isTwoWheeler(vehicle) ? 'bike' : 'car'} sky={sky} moving />
      <div className="v-scene-in">
        {back ? <Link to={back.to} className="v-back max-md:hidden"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{back.label}</Link> : null}
        <h1 className="v-h1"><span className="v-journey-day">{formatDay(at)}, </span><span>{formatClock(at)}</span></h1>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">{status}<p className="v-journey-ref">{text}</p></div>
      </div>
    </div>
  );
}
