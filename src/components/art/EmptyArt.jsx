import Photo from '../look/Photo';

const KIND = { motorcycle: 'bike', scooter: 'bike', scooty: 'bike', hatchback: 'car', plane: 'flight' };
// Nothing here yet: the vehicle of the list waits on an open road.
export default function EmptyArt({ type }) {
  const kind = KIND[type] ?? type;
  return <span className={`empty-road is-${kind}`} aria-hidden="true"><Photo type={kind} /></span>;
}
