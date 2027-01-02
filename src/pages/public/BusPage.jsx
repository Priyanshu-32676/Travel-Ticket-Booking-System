import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarClock, Check, ChevronRight, MapPinned, ReceiptText } from 'lucide-react';
import toast from 'react-hot-toast';
import PageHero from '../../components/layout/PageHero';
import Photo from '../../components/look/Photo';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getBusReminder, setBusReminder } from '../../services/travelServices';
import { travelServices } from '../../utils/travelServices';

const PLANNED = [
  [MapPinned, 'Boarding point of your choice', 'Tell us where you want to get on and off. We look for a bus that stops there.', 'sky'],
  [CalendarClock, 'Day and night buses', 'Seater, semi-sleeper and sleeper, for the time that suits you.', 'dusk'],
  [ReceiptText, 'The full price first', 'Fare and service charge in one quotation. You pay only after you accept it.', 'leaf'],
];

function NotifyMe() {
  const { isAuthenticated, role } = useAuth();
  const [on, setOn] = useState(null);
  const [busy, setBusy] = useState(false);
  const customer = isAuthenticated && role === 'customer';
  useEffect(() => {
    if (!customer) return undefined;
    let active = true;
    getBusReminder().then(({ data }) => { if (active) setOn(data === true); });
    return () => { active = false; };
  }, [customer]);

  async function change() {
    setBusy(true);
    const { data, error } = await setBusReminder(!on);
    setBusy(false);
    if (error) { toast.error(error); return; }
    setOn(data === true);
  }

  if (!customer) return <Link to="/login" state={{ from: { pathname: '/bus' } }} className="btn-primary max-sm:w-full"><BellRing className="h-5 w-5" aria-hidden="true" /> Sign in to be notified</Link>;
  return (
    <div>
      <button type="button" onClick={change} disabled={busy} aria-pressed={on === true} className={`${on ? 'btn-secondary' : 'btn-primary'} min-h-[48px] max-sm:w-full`}>
        {on ? <Check className="pop h-5 w-5 text-emerald-700" aria-hidden="true" /> : <BellRing className="h-5 w-5" aria-hidden="true" />} {on ? 'You are on the list' : 'Notify me'}
      </button>
      <p className="mt-3 max-w-md text-sm text-ink" role="status">{on ? 'We will send a notice and an e-mail when bus booking opens. Tap again to leave the list.' : 'One notice and one e-mail when it opens. Nothing else.'}</p>
    </div>
  );
}

export default function BusPage() {
  useDocumentTitle('Bus tickets');
  const { settings } = useAgencySettings();
  const open = settings?.busEnabled === true;
  return (
    <div>
      <PageHero
        breadcrumb={<p className="v-tag-pill">{open ? 'Now open' : 'Coming Soon'}</p>}
        title={open ? 'Book a bus ticket' : 'Bus tickets are on the way'} highlight=""
        intro={open ? 'Tell us where you want to go. We find the bus, send you the price and deliver the ticket.' : settings?.site?.bus_text || 'You cannot book buses yet. We tell you once, on the day it opens.'}
        action={open ? <Link to="/customer/bookings/new" state={{ serviceType: 'bus' }} className="btn-primary max-sm:w-full">Request a bus ticket</Link> : <NotifyMe />}
      ><Photo type="bus" eager className="v-hero-bus" /></PageHero>

      <div className="site-page">
        <section>
          <h2 className="display-title">{open ? 'What you get' : 'What we are preparing'}</h2>
          <ul className="v-why-grid">
            {PLANNED.map(([Icon, title, text, tint]) => <li key={title}><span className={`v-quick-icon is-${tint}`}><Icon className="h-6 w-6" aria-hidden="true" /></span><h3>{title}</h3><p>{text}</p></li>)}
          </ul>
        </section>

        <section className="mt-12 sm:mt-16">
          <h2 className="display-title">Travelling sooner?</h2>
          <ul className="v-ways">
            {travelServices(open).filter((t) => t.id !== 'bus').map((t) => (
              <li key={t.id}><Link to={t.to} state={t.state}>
                <span className="v-service-art is-row"><Photo type={t.id} /></span><span className="min-w-0 flex-1"><span className="block text-[17px] font-bold text-ink">{t.title}</span><span className="block text-sm text-slate-600">{t.text}</span></span><ChevronRight className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" />
              </Link></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
