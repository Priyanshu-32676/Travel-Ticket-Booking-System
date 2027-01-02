import { Bike, Bus, Car, Plane, Train } from 'lucide-react';
import { isRideMateEnabled } from '../services/rideFeatureFlag';

const FORM = '/customer/bookings/new';

// Every service of the website in one place, shared rides first, for the home page, the dashboard and the bus page. soon: shown, but not open yet.
// site: from Admin > Website, the words for the bus and which services stand first.
export function travelServices(busOpen, site) {
  const list = [
    ...(isRideMateEnabled() ? [
      { id: 'bike', icon: Bike, name: 'Bike pooling', title: 'Bike pooling', text: 'Share a two-wheeler with someone going your way.', action: 'Find a bike ride', to: '/customer/ridemate/find', state: { vehicle: 'motorcycle' }, offer: '/customer/ridemate/offer' },
      { id: 'car', icon: Car, name: 'Car pooling', title: 'Car pooling', text: 'Share an empty seat and the fuel cost.', action: 'Find a car ride', to: '/customer/ridemate/find', state: { vehicle: 'car' }, offer: '/customer/ridemate/offer' },
    ] : []),
    { id: 'train', icon: Train, name: 'Train', title: 'Train tickets', text: 'Personal help for every class of Indian Railways.', action: 'Request a ticket', to: FORM, state: { serviceType: 'train', bookingType: 'normal' } },
    { id: 'flight', icon: Plane, name: 'Flight', title: 'Flight tickets', text: 'India and abroad. You see the flight and the full price first.', action: 'Request a ticket', to: FORM, state: { serviceType: 'flight', bookingType: 'normal' } },
    busOpen
      ? { id: 'bus', icon: Bus, name: 'Bus', title: 'Bus tickets', text: 'Seater and sleeper buses between cities.', action: 'Request a ticket', to: FORM, state: { serviceType: 'bus', bookingType: 'normal' } }
      : { id: 'bus', icon: Bus, name: 'Bus', title: 'Bus tickets', text: site?.bus_text || 'We are preparing this service.', action: 'Get notified', to: '/bus', soon: true },
  ];
  const first = site?.featured ?? [];
  const place = (s) => { const i = first.indexOf(s.id === 'bike' || s.id === 'car' ? 'ridemate' : s.id); return i < 0 ? first.length : i; };
  return first.length ? list.sort((a, b) => place(a) - place(b)) : list;
}
