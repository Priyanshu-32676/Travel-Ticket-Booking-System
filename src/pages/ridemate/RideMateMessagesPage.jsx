import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessageSquareText } from 'lucide-react';
import RideConversation from '../../components/ridemate/RideConversation';
import { useRide } from '../../components/ridemate/rideContext';
import { Avatar, Button, Empty, Failed, Notice, PageTitle, Skeleton } from '../../components/ridemate/ui';
import { getRideConversations } from '../../services/rideBookingService';
import { formatAgo, formatDay } from '../../utils/rideFormat';

export default function RideMateMessagesPage() {
  const [params, setParams] = useSearchParams();
  const { flags, counts } = useRide();
  const open = params.get('with');
  const [state, setState] = useState({ loading: true, items: [], more: false, error: '' });
  const load = useCallback(async (offset = 0) => {
    const { data, error } = await getRideConversations(offset);
    setState((s) => ({ loading: false, items: error ? s.items : offset ? [...s.items, ...data] : data, more: data.length === 30, error: error || '' }));
  }, []);
  useEffect(() => { load(); }, [load, counts.messages, open]);

  const list = state.loading ? <Skeleton n={4} className="h-20" /> : state.error ? <Failed message={state.error} onRetry={() => load()} /> : !state.items.length ? (
    <Empty icon={MessageSquareText} title="No conversations yet" text="A conversation opens when a seat is confirmed. Use it to agree on the exact meeting point." action={<Button to="/customer/ridemate/rides" variant="secondary">My rides</Button>} />
  ) : (
    <>
      <ul className="rm-card divide-y divide-slate-100 overflow-hidden">
        {state.items.map((c) => (
          <li key={c.booking_id}>
            <button type="button" onClick={() => setParams({ with: c.booking_id })} aria-current={open === c.booking_id ? 'true' : undefined} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 ${open === c.booking_id ? 'bg-slate-100' : ''}`}>
              <Avatar name={c.other?.name} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="flex justify-between gap-2"><span className="truncate font-semibold text-ink">{c.other?.name}</span><span className="shrink-0 text-slate-600">{c.last_at ? formatAgo(c.last_at) : ''}</span></span>
                <span className="block truncate text-slate-600">{c.pickup_name} to {c.drop_name}, {formatDay(c.departure_at)}</span>
                <span className={`block truncate ${c.unread ? 'font-semibold text-ink' : 'text-slate-600'}`}>{c.last_body ? `${c.last_mine ? 'You: ' : ''}${c.last_body}` : 'No messages yet'}</span>
              </span>
              {c.unread ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-action-700 px-1.5 text-xs font-bold text-white">{c.unread}<span className="sr-only"> new</span></span> : null}
            </button>
          </li>
        ))}
      </ul>
      {state.more ? <Button variant="secondary" className="mt-3 w-full" onClick={() => load(state.items.length)}>Show older conversations</Button> : null}
    </>
  );
  return (
    <>
      <div className={open ? 'max-lg:hidden' : ''}><PageTitle title="Messages" /></div>
      {flags && !flags.chat_enabled ? <Notice className="mb-4" title="Chat is not open yet">You can read old conversations. New messages start when rides open.</Notice> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className={open ? 'max-lg:hidden' : ''}>{list}</div>
        {open ? <RideConversation key={open} bookingId={open} onBack={() => setParams({})} />
          : state.items.length ? <div className="hidden min-h-[24rem] place-items-center rounded-2xl border border-dashed border-slate-300 text-sm text-slate-600 lg:grid">Choose a conversation to read it.</div> : null}
      </div>
    </>
  );
}
