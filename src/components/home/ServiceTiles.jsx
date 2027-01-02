import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import Landscape from '../look/Landscape';

const SKY = { car: 'dusk', bike: 'morning', train: 'morning', flight: 'dusk', bus: 'night' }; // the tiles go through the day

// Every service as one picture that is a link. A service that is not open yet says so.
export default function ServiceTiles() {
  const { settings } = useAgencySettings();
  const list = travelServices(settings?.busEnabled, settings?.site);
  return (
    <ul className={`hm-tiles ${list.length < 5 ? 'is-three' : ''}`}>
      {list.map((s) => (
        <li key={s.id} className={`is-${s.id}`}>
          <Link to={s.to} state={s.state} className={`hm-tile is-${SKY[s.id]} ${s.soon ? 'is-soon' : ''}`}>
            <Landscape type={s.id} sky={SKY[s.id]} />
            <span className="hm-tile-words">
              {s.soon ? <span className="hm-tile-soon">Coming soon</span> : null}
              <span className="hm-tile-title">{s.title}</span>
              <span className="hm-tile-text">{s.text}</span>
            </span>
            <span className="hm-tile-go">{s.action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
