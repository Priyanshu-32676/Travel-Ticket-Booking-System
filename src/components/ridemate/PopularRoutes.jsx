import { useNavigate } from 'react-router-dom';

// The routes members really drove in the last 90 days, as the server counts them. Nothing is shown when there are none.
export default function PopularRoutes({ routes, search, onPick, className = '' }) {
  const navigate = useNavigate();
  if (!routes.length) return null;
  const pick = onPick ?? ((places) => navigate('/customer/ridemate/find', { state: { ...search, ...places } }));
  return (
    <div className={className}><h2 className="text-sm font-semibold text-slate-600">Often driven in the last 90 days</h2>
      <ul className="mt-2 flex flex-wrap gap-2">{routes.map((r) => <li key={`${r.pickup_name}${r.destination_name}`}><button type="button" className="rm-chip" onClick={() => pick({ pickup: { displayName: r.pickup_name, latitude: r.pickup_lat, longitude: r.pickup_lon }, destination: { displayName: r.destination_name, latitude: r.dest_lat, longitude: r.dest_lon } })}>{r.pickup_name} to {r.destination_name}</button></li>)}</ul>
    </div>
  );
}
