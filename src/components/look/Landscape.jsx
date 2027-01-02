import { Hills } from './Scene';
import Photo from './Photo';

// A piece of road (or rail, or sky) with a vehicle on it, for cards, empty lists and the heads of smaller pages.
// sky: 'morning', 'dusk' or 'night'; without it the theme decides. moving: the line of the road runs by.
export default function Landscape({ type = 'car', sky = '', moving = false, className = '', children }) {
  return (
    <div className={`v-land is-on-${type === 'flight' ? 'air' : type === 'train' ? 'rail' : 'road'} ${sky ? `is-${sky}` : ''} ${moving ? 'is-moving' : ''} ${className}`} aria-hidden="true">
      <span className="v-stars" /><span className="v-orb" /><Hills />
      <span className="v-land-road"><span /></span>
      <Photo key={type} type={type} className="v-land-photo" />
      {children}
    </div>
  );
}
