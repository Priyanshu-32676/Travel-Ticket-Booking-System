import { Link } from 'react-router-dom';

const P = '/customer/ridemate';
// The same person rides along today and drives tomorrow: one tap, the same pages around it.
export default function RoleSwitch({ role, className = '' }) {
  return (
    <div role="group" aria-label="Use RideMate as" className={`rm-segments ${className}`} style={{ '--n': 2, '--at': role === 'driver' ? 1 : 0 }}>
      {[['passenger', 'Passenger', P], ['driver', 'Driver', `${P}/drive`]].map(([id, label, to]) => <Link key={id} to={to} aria-current={role === id ? 'true' : undefined}>{label}</Link>)}
    </div>
  );
}
