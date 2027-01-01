import Vehicle from './Vehicles';

export default function EmptyArt({ type }) {
  return <span className="empty-road" aria-hidden="true"><Vehicle type={type} /></span>;
}
