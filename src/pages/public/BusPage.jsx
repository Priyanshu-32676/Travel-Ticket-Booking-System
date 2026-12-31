import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarClock, Check, MapPinned, ReceiptText } from 'lucide-react';
import toast from 'react-hot-toast';
import Reveal from '../../components/common/Reveal';
import BusScene from '../../components/layout/BusScene';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getBusReminder, setBusReminder } from '../../services/travelServices';
import { travelServices } from '../../utils/travelServices';

const PLANNED = [
  [MapPinned, 'Boarding point of your choice', 'Tell us where you want to get on and off. We look for a bus that stops there.'],
  [CalendarClock, 'Day and night buses', 'Seater, semi-sleeper and sleeper, for the time that suits you.'],
  [ReceiptText, 'The full price first', 'Fare and service charge in one quotation. You pay only after you accept it.'],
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

  if (!customer) return <Link to="/login" state={{ from: { pathname: '/bus' } }} className="btn-glow"><BellRing className="h-5 w-5" aria-hidden="true" /> Sign in to be notified</Link>;
  return (
    <div>
      <button type="button" onClick={change} disabled={busy} aria-pressed={on === true} className={on ? 'btn-ghost-dark' : 'btn-glow'}>
        {on ? <Check className="pop h-5 w-5 text-glow" aria-hidden="true" /> : <BellRing className="h-5 w-5" aria-hidden="true" />} {on ? 'You are on the list' : 'Notify me'}
      </button>
      <p className="mt-3 text-sm text-slate-300" role="status">{on ? 'We will send a notice and an e-mail when bus booking opens. Tap again to leave the list.' : 'One notice and one e-mail when it opens. Nothing else.'}</p>
    </div>
  );
}

export default function BusPage() {
  useDocumentTitle('Bus tickets');
  const { settings } = useAgencySettings();
  const open = settings?.busEnabled === true;
  return (
    <div>
      <section className="on-dark overflow-hidden bg-ink text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 pb-10 pt-10 sm:px-6 sm:pt-14 lg:grid-cols-12 lg:pb-16">
          <div className="lg:col-span-5">
            <p className="enter inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-sm font-semibold text-glow"><span className="live-dot" aria-hidden="true" /> {open ? 'Now open' : 'Coming Soon'}</p>
            <h1 className="enter enter-1 mt-4 text-4xl font-bold leading-[1.05] sm:text-5xl lg:text-6xl">Bus tickets, <span className="block text-glow">without the hassle.</span></h1>
            <p className="enter enter-2 mt-4 max-w-xl text-lg leading-relaxed text-slate-300">{open ? 'Tell us where you want to go. We find the bus, send you the price and deliver the ticket.' : settings?.site?.bus_text || 'We are preparing bus booking with the same personal help you know from our train and flight service. You cannot book buses yet.'}</p>
            <div className="enter enter-3 mt-7">{open ? <Link to="/customer/bookings/new" state={{ serviceType: 'bus' }} className="btn-glow">Request a bus ticket</Link> : <NotifyMe />}</div>
          </div>
          <BusScene className="lg:col-span-7" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        <h2 className="display-title">{open ? 'What you get' : 'What we are preparing'}</h2>
        <ul className="mt-8 grid gap-5 md:grid-cols-3">
          {PLANNED.map(([Icon, title, text], i) => (
            <Reveal as="li" key={title} order={i} className="card-surface p-6">
              <span className="icon-tile"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <h3 className="mt-4 text-xl font-semibold text-ink">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-600">{text}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <h2 className="display-title">Travelling sooner?</h2>
          <p className="mt-3 text-lg text-slate-600">These services are open today.</p>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {travelServices(open).filter((t) => t.id !== 'bus').map((t, i) => (
              <Reveal as="li" key={t.id} order={i}>
                <Link to={t.to} state={t.state} className="card-surface card-lift service flex h-full items-center gap-4 p-5">
                  <span className="icon-tile"><t.icon className={`h-6 w-6 go-${t.id}`} aria-hidden="true" /></span>
                  <span><span className="block text-lg font-semibold text-ink">{t.title}</span><span className="block text-sm text-slate-600">{t.text}</span></span>
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
