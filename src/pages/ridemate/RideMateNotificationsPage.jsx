import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, CarFront, CheckCheck, IndianRupee, Megaphone, MessageSquareText, Settings2, ShieldCheck, TicketCheck, UserPlus, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useRide } from '../../components/ridemate/rideContext';
import RideNoticeSettings from '../../components/ridemate/RideNoticeSettings';
import { Button, Empty, Failed, PageTitle, Sheet, Skeleton } from '../../components/ridemate/ui';
import { getRideUpdates, markRideUpdatesRead } from '../../services/rideBookingService';
import { markAllNoticesRead } from '../../services/rideNoticeService';
import { formatAgo, formatRideTime } from '../../utils/rideFormat';

const P = '/customer/ridemate';
// Where each kind of notice leads. The first match counts.
const KIND = [
  [/MESSAGE/, MessageSquareText, `${P}/messages`], [/INVITE_DECLINED|INVITE_ACCEPTED|REQUEST_NEARBY/, CarFront, `${P}/rides?tab=offered`], [/INVITE/, UserPlus, `${P}/request`], [/COMMUNITY/, Users, `${P}/account#communities`],
  [/TO_CHECK/, ShieldCheck, '/admin/ridemate'], [/REVIEW|DOCUMENT|EXPIR|MEMBER|COLLEGE|PHONE/, ShieldCheck, `${P}/verification`], [/GEO/, Bell, '/admin/ridemate'],
  [/REPORT|SAFETY|ACCOUNT/, ShieldCheck, `${P}/safety`], [/ANNOUNCEMENT|PROMOTION/, Megaphone, P], [/PAYOUT/, IndianRupee, `${P}/payments?as=driver`], [/PAY|PAID|REFUND/, IndianRupee, `${P}/payments`], [/BOOKING|RIDE/, TicketCheck, `${P}/rides`],
];
const kindOf = (type) => KIND.find(([test]) => test.test(String(type).toUpperCase())) ?? [null, Bell, P];

export default function RideMateNotificationsPage() {
  const { refreshCounts, counts } = useRide();
  const [params, setParams] = useSearchParams();
  const settings = params.get('settings') === '1'; // e-mails link here
  const [state, setState] = useState({ loading: true, items: [], more: false, error: '' });
  const load = useCallback(async (offset = 0) => {
    const { data, error } = await getRideUpdates(offset);
    setState((s) => ({ loading: false, items: error ? s.items : offset ? [...s.items, ...data] : data, more: data.length === 30, error: error || '' }));
  }, []);
  useEffect(() => { load(); }, [load, counts.notifications]);

  async function read(ids) {
    if (!ids.length) return;
    const { error } = await markRideUpdatesRead(ids);
    if (error) { toast.error(error); return; }
    setState((s) => ({ ...s, items: s.items.map((u) => (ids.includes(u.id) ? { ...u, is_read: true } : u)) }));
    refreshCounts();
  }

  async function readAll() {
    const { error } = await markAllNoticesRead();
    if (error) { toast.error(error); return; }
    setState((s) => ({ ...s, items: s.items.map((u) => ({ ...u, is_read: true })) }));
    refreshCounts();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Notifications" action={<div className="flex flex-wrap gap-2">{counts.notifications || state.items.some((u) => !u.is_read) ? <Button variant="secondary" small icon={CheckCheck} onClick={readAll}>Mark all as read</Button> : null}<Button variant="secondary" small icon={Settings2} onClick={() => setParams({ settings: '1' }, { replace: true })}>Settings</Button></div>} />
      {state.loading ? <Skeleton n={4} className="h-20" /> : state.error && !state.items.length ? <Failed message={state.error} onRetry={() => load()} /> : !state.items.length ? (
        <Empty icon={Bell} title="Nothing new" text="Answers from drivers, seat requests and document decisions appear here." />
      ) : (
        <ul className="rm-card divide-y divide-slate-100 overflow-hidden">
          {state.items.map((u) => {
            const [, Icon, page] = kindOf(u.event_type);
            const to = u.link || page;
            return (
              <li key={u.id}>
                <Link to={to} onClick={() => read(u.is_read ? [] : [u.id])} className={`flex gap-3 px-4 py-4 hover:bg-slate-50 ${u.is_read ? '' : 'bg-orange-50/60'}`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-ink"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="flex items-start justify-between gap-3"><span className="font-semibold text-ink">{u.title}{u.is_read ? null : <span className="sr-only"> (new)</span>}</span><time dateTime={u.created_at} title={formatRideTime(u.created_at)} className="shrink-0 text-slate-600">{formatAgo(u.created_at)}</time></span>
                    <span className="mt-0.5 block text-slate-700">{u.body.replaceAll('_', ' ')}</span>
                  </span>
                  {u.is_read ? null : <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-action-700" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {state.more ? <Button variant="secondary" className="mt-4 w-full" onClick={() => load(state.items.length)}>Show older</Button> : null}
      <Sheet open={settings} title="Notification settings" onClose={() => setParams({}, { replace: true })}><RideNoticeSettings /></Sheet>
    </div>
  );
}
