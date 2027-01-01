import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const places = (r) => ({ pickup: { displayName: r.pickup_name, latitude: r.pickup_lat, longitude: r.pickup_lon }, destination: { displayName: r.destination_name, latitude: r.dest_lat, longitude: r.dest_lon } });

// The routes members really drove in the last 90 days, as the server counts them. Nothing is shown when there are none.
export default function PopularRoutes({ routes, search, onPick, className = '' }) {
  const navigate = useNavigate();
  if (!routes.length) return null;
  const pick = onPick ?? ((way) => navigate('/customer/ridemate/find', { state: { ...search, ...way } }));
  return (
    <section aria-labelledby="popular" className={className}>
      <h2 id="popular" className="v-h2">Popular routes</h2><p className="v-sub">Often driven in the last 90 days</p>
      <ul className={`v-routes ${routes.length === 1 ? 'is-one' : ''}`}>{routes.map((r, i) => (
        <li key={`${r.pickup_name}${r.destination_name}`}><button type="button" className={`v-route press is-${i % 3}`} onClick={() => pick(places(r))}>
          <span className="v-legs"><span className="truncate">{r.pickup_name}</span><span className="sr-only"> to </span><span className="truncate">{r.destination_name}</span></span><span aria-hidden="true" className="v-route-go"><ArrowRight className="h-4 w-4" /></span>
        </button></li>))}</ul>
    </section>
  );
}
