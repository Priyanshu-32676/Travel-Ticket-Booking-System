import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarClock, Check, ChevronRight, MapPinned, ReceiptText } from 'lucide-react';
import toast from 'react-hot-toast';
import Vehicle from '../../components/art/Vehicles';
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

  if (!customer) return <Link to="/login" state={{ from: { pathname: '/bus' } }} className="btn-primary max-sm:w-full"><BellRing className="h-5 w-5" aria-hidden="true" /> Sign in to be notified</Link>;
  return (
    <div>
      <button type="button" onClick={change} disabled={busy} aria-pressed={on === true} className={`${on ? 'btn-secondary' : 'btn-primary'} min-h-[48px] max-sm:w-full`}>
        {on ? <Check className="pop h-5 w-5 text-emerald-700" aria-hidden="true" /> : <BellRing className="h-5 w-5" aria-hidden="true" />} {on ? 'You are on the list' : 'Notify me'}
      </button>
      <p className="mt-3 text-sm text-slate-600" role="status">{on ? 'We will send a notice and an e-mail when bus booking opens. Tap again to leave the list.' : 'One notice and one e-mail when it opens. Nothing else.'}</p>
    </div>
  );
}

export default function BusPage() {
  useDocumentTitle('Bus tickets');
  const { settings } = useAgencySettings();
  const open = settings?.busEnabled === true;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-8">
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card md:grid md:grid-cols-2">
        <div className="on-dark bg-hero md:order-2 md:grid md:items-end"><BusScene className="mx-auto max-h-[190px] w-full max-w-[460px] md:max-h-none md:max-w-none" /></div>
        <div className="p-5 sm:p-8 lg:p-10">
          <p className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-[13px] font-bold text-action-700 ring-1 ring-inset ring-orange-200">{open ? 'Now open' : 'Coming Soon'}</p>
          <h1 className="mt-3 text-[26px] font-extrabold leading-tight text-ink sm:text-4xl">{open ? 'Book a bus ticket' : 'Bus tickets are on the way'}</h1>
          <p className="mt-2 max-w-md text-slate-600">{open ? 'Tell us where you want to go. We find the bus, send you the price and deliver the ticket.' : settings?.site?.bus_text || 'You cannot book buses yet. We tell you once, on the day it opens.'}</p>
          <div className="mt-5">{open ? <Link to="/customer/bookings/new" state={{ serviceType: 'bus' }} className="btn-primary max-sm:w-full">Request a bus ticket</Link> : <NotifyMe />}</div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="home-h2">{open ? 'What you get' : 'What we are preparing'}</h2>
        <ul className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-3">
          {PLANNED.map(([Icon, title, text]) => (
            <li key={title} className="flex gap-3"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span><span className="block font-bold text-ink">{title}</span><span className="text-sm leading-relaxed text-slate-600">{text}</span></span></li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="home-h2">Travelling sooner?</h2>
        <ul className="list-card mt-3 md:grid md:grid-cols-2 md:divide-y-0">
          {travelServices(open).filter((t) => t.id !== 'bus').map((t) => (
            <li key={t.id}><Link to={t.to} state={t.state} className="press flex min-h-[68px] items-center gap-4 px-4 py-2.5 hover:bg-slate-50">
              <span className="w-14 shrink-0"><Vehicle type={t.id} /></span><span className="min-w-0 flex-1"><span className="block font-bold text-ink">{t.title}</span><span className="block text-sm text-slate-600">{t.text}</span></span><ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            </Link></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
