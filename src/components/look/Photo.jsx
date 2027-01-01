import { VehicleCardArtwork } from '../ridemate/RideMateArtwork';
import car from '../../assets/ride/suv.webp';
import bike from '../../assets/ride/rider.webp';
import train from '../../assets/ride/train.webp';
import flight from '../../assets/ride/plane.webp';
import bus from '../../assets/ride/bus.webp';

const PHOTO = { car: [car, 560, 314], bike: [bike, 460, 592], train: [train, 760, 375], flight: [flight, 640, 207], bus: [bus, 560, 327] };

// A kind of vehicle, cut out of our own picture. It stands for the kind, it is never a photo of the vehicle somebody offers.
export default function Photo({ type, className = '', eager = false }) {
  if (type === 'scooty') return <VehicleCardArtwork type="scooter" className={`v-photo is-scooty ${className}`} />; // there is no picture of a scooter
  const [src, width, height] = PHOTO[type] ?? PHOTO.car;
  return <img src={src} width={width} height={height} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable="false" className={`v-photo is-${type} ${className}`} />;
}
