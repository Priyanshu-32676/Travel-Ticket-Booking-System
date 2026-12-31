import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowLeft, Banknote, BarChart3, CalendarRange, Car, ClipboardList, FileCheck2, Gauge, History, MapPinned, Megaphone, Menu, Settings2, ShieldAlert, Star, TicketCheck, UserRoundCheck, Users,
} from 'lucide-react';
import RideAdminList from '../../components/ridemate/RideAdminList';
import RideAdminMember from '../../components/ridemate/RideAdminMember';
import { RideGeoPanel, RideOverviewPanel, RidePaymentsPanel, RideReportsPanel, RideReviewsPanel, RideSettingsPanel, RideStatesPanel } from '../../components/ridemate/RideAdminPanels';
import { AskHost, Sheet } from '../../components/ridemate/ui';
import { getRideAdminMetrics } from '../../services/rideBookingService';
import { istDate } from '../../utils/rideFormat';

const GROUPS = [
  ['', [['overview', 'Overview', Gauge]]],
  ['To check', [['check-members', 'Member verification', UserRoundCheck, 'members'], ['check-documents', 'Document verification', FileCheck2, 'documents'], ['check-vehicles', 'Vehicle verification', Car, 'vehicles'], ['reports', 'Safety reports', ShieldAlert, 'reports']]],
  ['People', [['members', 'Members', Users], ['drivers', 'Drivers', UserRoundCheck], ['vehicles', 'Vehicles', Car], ['reviews', 'Ratings and reviews', Star]]],
  ['Rides', [['active', 'Active rides', Activity], ['rides', 'Published rides', CalendarRange], ['requests', 'Ride requests', Megaphone], ['bookings', 'Bookings', TicketCheck], ['payments', 'Payments', Banknote]]],
  ['Control', [['maps', 'Geoapify usage', BarChart3], ['states', 'State configuration', MapPinned], ['settings', 'Settings', Settings2], ['audit', 'Audit log', History]]],
];
const ALL = GROUPS.flatMap(([, items]) => items);

export default function AdminRideMatePage() {
  const [params, setParams] = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [waiting, setWaiting] = useState({});
  const [version, setVersion] = useState(0); // a decision in the side sheet refreshes the list behind it
  const id = ALL.some(([k]) => k === params.get('section')) ? params.get('section') : 'overview';
  const person = params.get('member');
  const label = ALL.find(([k]) => k === id)[1];

  const refresh = useCallback(async () => {
    const today = istDate();
    const { data } = await getRideAdminMetrics(today, today);
    if (data) setWaiting(data.waiting);
  }, []);
  useEffect(() => { refresh(); }, [refresh, id, version]);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const openMember = useCallback((userId, documentId) => setParams((p) => { const n = new URLSearchParams(p); n.set('member', userId); if (documentId) n.set('document', documentId); else n.delete('document'); return n; }), [setParams]);
  const closeMember = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('member'); n.delete('document'); return n; });

  const nav = (
    <nav aria-label="RideMate administration" className="space-y-4 text-sm">
      {GROUPS.map(([title, items]) => (
        <div key={title || 'top'}>
          {title ? <p className="px-3 pb-1 font-semibold text-slate-600">{title}</p> : null}
          <ul>
            {items.map(([k, l, Icon, count]) => (
              <li key={k}><Link to={`?section=${k}`} onClick={() => setMenu(false)} aria-current={k === id ? 'page' : undefined} className={`flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 font-semibold ${k === id ? 'bg-ink text-white' : 'text-ink hover:bg-slate-200/60'}`}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="flex-1">{l}</span>{waiting[count] ? <span className={`rounded-full px-1.5 py-0.5 text-xs font-bold leading-none text-white ${count === 'reports' && waiting.urgent ? 'bg-rose-700' : 'bg-action-700'}`}>{waiting[count]}<span className="sr-only"> waiting</span></span> : null}
              </Link></li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
  const list = (kind, props) => <RideAdminList key={`${id}${version}`} kind={kind} onMember={openMember} {...props} />;
  const panel = {
    overview: () => <RideOverviewPanel key={version} />,
    'check-members': () => list('members', { fixed: 'pending' }), 'check-documents': () => list('documents', { fixed: 'pending' }), 'check-vehicles': () => list('vehicles', { fixed: 'pending' }),
    members: () => list('members'), drivers: () => list('drivers'), vehicles: () => list('vehicles'), active: () => list('rides', { fixed: 'IN_PROGRESS' }), rides: () => list('rides'), requests: () => list('requests'), bookings: () => list('bookings'), audit: () => list('audit'),
    reports: () => <RideReportsPanel onMember={openMember} />, reviews: () => <RideReviewsPanel />, payments: () => <RidePaymentsPanel />, maps: () => <RideGeoPanel />, states: () => <RideStatesPanel />, settings: () => <RideSettingsPanel />,
  }[id];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="on-dark sticky top-0 z-40 bg-ink text-white">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" className="-ml-2 grid h-11 w-11 place-items-center rounded-full hover:bg-white/10 lg:hidden"><Menu className="h-6 w-6" aria-hidden="true" /></button>
          <p className="flex items-center gap-2 font-display text-lg font-bold"><ClipboardList className="h-5 w-5 text-glow" aria-hidden="true" />RideMate <span className="text-glow">Admin</span></p>
          <Link to="/admin" className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-slate-200 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-sm:sr-only">YatraSetu Admin</span></Link>
        </div>
      </header>
      <div className="lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] overflow-y-auto border-r border-slate-200 p-4 lg:block">{nav}</aside>
        <main className="badge-room min-w-0 px-4 py-6 sm:px-6 lg:px-8"><h1 className="rm-h1 mb-5">{label}</h1>{panel()}</main>
      </div>
      <Sheet open={menu} title="Menu" onClose={() => setMenu(false)}>{nav}</Sheet>
      {person ? <RideAdminMember key={person} userId={person} documentId={params.get('document')} onClose={closeMember} onChange={changed} /> : null}
      <AskHost />
    </div>
  );
}
