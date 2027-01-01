import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowLeft, Ban, Banknote, BarChart3, BellRing, CalendarRange, Camera, Car, ClipboardList, Clock, Copy, FileCheck2, Files, Gauge, Gavel, GraduationCap, HandHeart, HeartPulse, History, IdCard, MapPinned, Megaphone, Menu, RotateCcw, Scale, School, Settings2, ShieldAlert, ShieldCheck, Star, TicketCheck, TriangleAlert, UserRoundCheck, UserRoundX, Users,
} from 'lucide-react';
import RideAdminCommunication from '../../components/ridemate/RideAdminCommunication';
import RideAdminHealth from '../../components/ridemate/RideAdminHealth';
import RideAdminCommunities from '../../components/ridemate/RideAdminCommunities';
import RideAdminList from '../../components/ridemate/RideAdminList';
import { RideAppealsPanel } from '../../components/ridemate/RideAdminConduct';
import { RideFraudPanel, RideLegalPanel } from '../../components/ridemate/RideAdminLegal';
import RideAdminMember from '../../components/ridemate/RideAdminMember';
import RideSettlements from '../../components/ridemate/RideSettlements';
import { RideGeoPanel, RideOverviewPanel, RideReportsPanel, RideReviewsPanel, RideStatesPanel } from '../../components/ridemate/RideAdminPanels';
import RideSettingsPanel from '../../components/ridemate/RideAdminSettings';
import { AskHost, Sheet } from '../../components/ridemate/ui';
import { getRideReviewCounts } from '../../services/rideVerificationService';
import { BRAND } from '../../config/brand';

const GROUPS = [
  ['', [['overview', 'Overview', Gauge]]],
  ['Documents to check', [['corrected', 'Corrected, check first', RotateCcw, 'corrected'], ['identity', 'Identity and photo', IdCard, 'identity'], ['student', 'Students', GraduationCap, 'student'], ['driver', 'Driving licences', FileCheck2, 'driver'], ['photos', 'Vehicle photos', Camera, 'photos'], ['papers', 'RC and other papers', FileCheck2, 'papers'], ['insurance', 'Insurance', ShieldCheck, 'insurance']]],
  ['To decide', [['check-members', 'Members', UserRoundCheck, 'members'], ['check-vehicles', 'Vehicles', Car, 'vehicles'], ['conflicts', 'Same number plate', Copy, 'conflicts'], ['flagged', 'Rides without valid papers', TriangleAlert, 'rides'], ['reports', 'Safety reports', ShieldAlert, 'reports'], ['appeals', 'Asked to look again', Scale, 'appeals'], ['claims', 'Fraud assistance', HandHeart, 'claims']]],
  ['Follow-up', [['expired', 'Expired documents', Clock, ''], ['resubmission', 'Sent back', RotateCcw, ''], ['suspended', 'Suspended documents', Ban, ''], ['suspended-members', 'Suspended members', UserRoundX, ''], ['suspended-vehicles', 'Suspended vehicles', Ban, '']]],
  ['People', [['members', 'Members', Users], ['drivers', 'Drivers', UserRoundCheck], ['vehicles', 'Vehicles', Car], ['documents', 'All documents', Files], ['communities', 'Communities', School], ['reviews', 'Ratings and reviews', Star]]],
  ['Rides', [['active', 'Active rides', Activity], ['rides', 'Published rides', CalendarRange], ['requests', 'Ride requests', Megaphone], ['bookings', 'Bookings', TicketCheck], ['payments', 'Settlements', Banknote]]],
  ['Control', [['health', 'System health', HeartPulse], ['communication', 'Communication', BellRing], ['maps', 'Map usage', BarChart3], ['legal', 'Legal requirements', Gavel], ['states', 'State configuration', MapPinned], ['settings', 'Settings', Settings2], ['audit', 'Audit log', History]]],
];
const ALL = GROUPS.flatMap(([, items]) => items);

export default function AdminRideMatePage() {
  const [params, setParams] = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [waiting, setWaiting] = useState({});
  const [version, setVersion] = useState(0); // a decision in the side sheet refreshes the list behind it
  const wanted = params.get('section') === 'check-documents' ? 'identity' : params.get('section'); // links in older notices
  const id = ALL.some(([k]) => k === wanted) ? wanted : 'overview';
  const person = params.get('member');
  const label = ALL.find(([k]) => k === id)[1];

  const refresh = useCallback(async () => {
    const { data } = await getRideReviewCounts();
    if (data) setWaiting(data);
  }, []);
  useEffect(() => { refresh(); }, [refresh, id, version]);
  useEffect(() => { document.querySelector('.a-nav .is-here')?.scrollIntoView?.({ block: 'nearest' }); }, [id]);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const openMember = useCallback((userId, documentId) => setParams((p) => { const n = new URLSearchParams(p); n.set('member', userId); if (documentId) n.set('document', documentId); else n.delete('document'); return n; }), [setParams]);
  const closeMember = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('member'); n.delete('document'); return n; });

  const nav = (
    <nav aria-label="RideMate administration" className="space-y-4 text-sm">
      {GROUPS.map(([title, items]) => (
        <div key={title || 'top'}>
          {title ? <p className="a-group">{title}</p> : null}
          <ul>
            {items.map(([k, l, Icon, count]) => (
              <li key={k}><Link to={`?section=${k}`} onClick={() => setMenu(false)} aria-current={k === id ? 'page' : undefined} className={`a-link !justify-start gap-3 ${k === id ? 'is-here' : ''}`}>
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" /><span className="flex-1">{l}</span>{waiting[count] ? <span className={`a-count ${count === 'reports' && waiting.urgent ? 'is-urgent' : ''}`}>{waiting[count]}<span className="sr-only"> waiting</span></span> : null}
              </Link></li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
  const list = (kind, props) => <RideAdminList key={`${id}${version}`} kind={kind} onMember={openMember} {...props} />;
  const panel = {
    overview: () => <RideOverviewPanel key={version} />, health: () => <RideAdminHealth />,
    'check-members': () => list('members', { fixed: 'pending' }), 'check-vehicles': () => list('vehicles', { fixed: 'pending' }),
    ...Object.fromEntries(['corrected', 'identity', 'student', 'driver', 'photos', 'papers', 'insurance', 'expired', 'resubmission', 'suspended'].map((q) => [q, () => list('queue', { queue: q })])),
    conflicts: () => list('conflicts', { queue: 'conflicts' }), flagged: () => list('flagged', { queue: 'rides' }), 'suspended-members': () => list('members', { fixed: 'suspended' }), 'suspended-vehicles': () => list('vehicles', { fixed: 'suspended' }), documents: () => list('documents'),
    members: () => list('members'), drivers: () => list('drivers'), vehicles: () => list('vehicles'), active: () => list('rides', { fixed: 'IN_PROGRESS' }), rides: () => list('rides'), requests: () => list('requests'), bookings: () => list('bookings'), audit: () => list('audit'),
    reports: () => <RideReportsPanel onMember={openMember} />, communities: () => <RideAdminCommunities onMember={openMember} />, reviews: () => <RideReviewsPanel />, appeals: () => <RideAppealsPanel />, claims: () => <RideFraudPanel />, legal: () => <RideLegalPanel />, payments: () => <RideSettlements key={params.get('show') ?? ''} show={params.get('show') ?? ''} />, communication: () => <RideAdminCommunication onMember={openMember} />, maps: () => <RideGeoPanel />, states: () => <RideStatesPanel />, settings: () => <RideSettingsPanel />,
  }[id];

  return (
    <div className="v-admin is-rides min-h-screen text-slate-900">
      <header className="a-head on-dark text-white">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" className="-ml-2 grid h-11 w-11 place-items-center rounded-full hover:bg-snow/10 lg:hidden"><Menu className="h-6 w-6" aria-hidden="true" /></button>
          <p className="flex items-center gap-2 font-display text-lg font-bold"><ClipboardList className="h-5 w-5 text-glow" aria-hidden="true" />RideMate <span className="text-glow">Admin</span></p>
          <Link to="/admin" className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-slate-200 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-sm:sr-only">{BRAND} Admin</span></Link>
        </div>
      </header>
      <div className="lg:pl-[284px]">
        <aside className="a-side on-dark fixed inset-y-0 left-0 hidden w-[272px] pt-[68px] text-white lg:block"><div className="a-nav h-full overflow-y-auto px-3 pb-5">{nav}</div></aside>
        <main className="badge-room mx-auto min-w-0 max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:pb-12"><h1 className="rm-h1 mb-5">{label}</h1>{panel()}</main>
      </div>
      <Sheet open={menu} title="Menu" onClose={() => setMenu(false)}><div className="a-sheet">{nav}</div></Sheet>
      {person ? <RideAdminMember key={person} userId={person} documentId={params.get('document')} onClose={closeMember} onChange={changed} /> : null}
      <AskHost />
    </div>
  );
}
