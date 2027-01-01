import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import Landscape from '../look/Landscape';

// A service as a window on a journey: its vehicle under the sky, and below it what one can do.
// ticketsOnly: the home page shows the shared rides in a part of their own.
export function ServiceCards({ ticketsOnly = false }) {
  const { settings } = useAgencySettings();
  const list = travelServices(settings?.busEnabled, settings?.site).filter((s) => !ticketsOnly || (s.id !== 'bike' && s.id !== 'car'));
  return (
    <ul className="v-windows">
      {list.map((s) => (
        <li key={s.id}>
          <Link to={s.to} state={s.state} className={`v-window ${s.soon ? 'is-soon' : ''}`}>
            <Landscape type={s.id} />
            {s.soon ? <span className="v-window-soon">Coming soon</span> : null}
            <span className="v-window-words">
              <span className="v-window-title">{s.title}</span>
              <span className="block text-[15px] leading-snug text-slate-600">{s.text}</span>
              <span className="v-more mt-auto pt-3">{s.action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
