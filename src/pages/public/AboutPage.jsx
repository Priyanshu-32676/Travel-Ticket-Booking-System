import { Link } from 'react-router-dom';
import { HERO, HERO_AVIF } from '../../utils/rideHero';
import PageHero from '../../components/layout/PageHero';
import Landscape from '../../components/look/Landscape';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { COMPANY, FORMERLY } from '../../config/brand';

const WAYS = [
  { type: 'car', sky: 'morning', title: 'Every day, together', text: 'With RideMate, people on the same way share a bike or a car, to college, to work or to another city. The driver pays a part of the cost too, and nobody drives for profit.', to: '/ridemate', action: 'Shared rides' },
  { type: 'train', sky: 'dusk', title: 'Far away, with help', text: 'For train and flight tickets, tell us where and when. We send you the fare and our service charge, and you decide. The ticket then waits in My trips. Whether we get it depends on free seats.', to: '/services', action: 'Tickets' },
];

export default function AboutPage() {
  useDocumentTitle('About Us');
  return (
    <article>
      <PageHero title="About us" highlight="" intro={`${COMPANY} is for the way you go every day. Members share bike and car rides, and our team helps with train and flight tickets.`} image={{ src: HERO.src, avif: HERO_AVIF }} imageAlt="" />
      <div className="site-page">
        <h2 className="display-title">How we help</h2>
        <div className="mt-6 space-y-4 sm:space-y-6">
          {WAYS.map((w, i) => (
            <section key={w.title} className={`v-story ${i % 2 ? 'is-turned' : ''}`}>
              <Landscape type={w.type} sky={w.sky} moving />
              <div><h3 className="v-show-title">{w.title}</h3><p className="mt-3 leading-relaxed text-slate-600 sm:text-lg">{w.text}</p><Link className={`${i ? 'btn-secondary' : 'btn-primary'} mt-6 px-7`} to={w.to}>{w.action}</Link></div>
            </section>
          ))}
        </div>
        <section className="v-night on-dark mt-4 flex flex-col gap-5 p-6 sm:mt-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-2xl text-slate-300 sm:text-lg">{COMPANY} was called {FORMERLY} until the end of 2026. It is the same team, and your account and bookings are the same too.</p>
          <Link className="btn-glow shrink-0 px-7" to="/contact">Contact us</Link>
        </section>
      </div>
    </article>
  );
}
