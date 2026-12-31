import { lazy } from 'react';

const loaders = {}; // per page: the files it is made of
// Like React.lazy, but a page that was fetched already shows at once, without "Loading..." in between.
function page(path, load) {
  let Ready = null;
  const get = () => load().then((m) => { Ready = m.default; return m; });
  const Later = lazy(get);
  (loaders[path] ??= []).push(get);
  return function Page(props) { return Ready ? <Ready {...props} /> : <Later {...props} />; };
}
export const AboutPage = page('/about', () => import('../pages/public/AboutPage'));
export const ServicesPage = page('/services', () => import('../pages/public/ServicesPage'));
export const BusPage = page('/bus', () => import('../pages/public/BusPage'));
export const OffersPage = page('/offers', () => import('../pages/public/OffersPage'));
export const ContactPage = page('/contact', () => import('../pages/public/ContactPage'));

// The public page of RideMate is a frame with the page in it.
export const RideMateLayout = page('/ridemate', () => import('../components/ridemate/RideMateLayout'));
export const RideMateLandingPage = page('/ridemate', () => import('../pages/ridemate/RideMateLandingPage'));

export const preloadPage = (path) => Promise.all((loaders[path] ?? []).map((get) => get()));
