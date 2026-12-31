import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Flag, RotateCw, Send, WifiOff } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import RideReportForm from './RideReportForm';
import RideStatusBadge from './RideStatusBadge';
import { useRide } from './rideContext';
import { Button, Empty, Failed, Person, Sheet, Skeleton } from './ui';
import { getRideBooking, getRideFlags, getRideMessages, markRideMessagesRead, sendRideMessage, subscribeToRideBooking } from '../../services/rideBookingService';
import { formatClock, formatDay, isLiveBooking } from '../../utils/rideFormat';

const QUICK = { passenger: ['I am at the pickup point', 'I will be 5 minutes late', 'Please share a landmark'], driver: ['I am on my way', 'I will be 5 minutes late', 'Where exactly are you?'] };

const newItem = (body) => ({ id: crypto.randomUUID(), body: body.trim(), at: Date.now(), failed: '' });

// One conversation. It belongs to a booking, so only its passenger and driver can open it.
export default function RideConversation({ bookingId, onBack }) {
  const userId = useContext(AuthContext)?.user?.id;
  const { refreshCounts } = useRide();
  const [booking, setBooking] = useState(null);
  const [enabled, setEnabled] = useState(null);
  const [messages, setMessages] = useState(null);
  const [opened] = useState(() => new Date().toISOString());
  const [outbox, setOutbox] = useState([]); // written here, not yet confirmed by the server
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState(false);
  const list = useRef(null);

  const loadBooking = useCallback(async () => {
    const { data, error: e } = await getRideBooking(bookingId);
    if (data) setBooking(data);
    setError(data ? '' : e);
  }, [bookingId]);
  const loadMessages = useCallback(async () => {
    const { data, error: e } = await getRideMessages(bookingId);
    if (e) return null; // keep what is on the screen
    setMessages(data);
    if (data.some((m) => m.sender_id !== userId && !m.read_at)) { await markRideMessagesRead(bookingId); refreshCounts(); }
    return data;
  }, [bookingId, userId, refreshCounts]);
  useEffect(() => { loadBooking(); loadMessages(); getRideFlags().then((f) => setEnabled(Boolean(f.chat_enabled))); }, [loadBooking, loadMessages]);

  const rideId = booking?.ride_id;
  useEffect(() => {
    if (!rideId || !userId) return undefined;
    return subscribeToRideBooking({ bookingId, rideId, userId, onMessage: loadMessages, onLocation: () => {}, onUpdate: loadBooking, onState: setConnected });
  }, [bookingId, rideId, userId, loadMessages, loadBooking]);
  useEffect(() => { // messages still arrive, more slowly, while the live connection is down
    if (connected) { loadMessages(); return undefined; }
    const t = setInterval(loadMessages, 15000);
    return () => clearInterval(t);
  }, [connected, loadMessages]);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages?.length, outbox.length]);

  async function deliver(item) {
    setOutbox((o) => o.map((x) => (x.id === item.id ? { ...x, failed: '' } : x)));
    const { error: e } = await sendRideMessage(bookingId, item.body);
    if (!e) await loadMessages();
    setOutbox((o) => (e ? o.map((x) => (x.id === item.id ? { ...x, failed: e } : x)) : o.filter((x) => x.id !== item.id)));
  }
  function send(body) {
    if (!body.trim()) return;
    const item = newItem(body);
    setOutbox((o) => [...o, item]);
    setText('');
    deliver(item);
  }
  async function retry(item) {
    // The first try may have arrived although its answer was lost. Look before sending it twice.
    const now = await loadMessages();
    if (now?.some((m) => m.sender_id === userId && m.body === item.body && new Date(m.created_at) >= item.at - 60000)) setOutbox((o) => o.filter((x) => x.id !== item.id));
    else deliver(item);
  }

  if (error && !booking) return <Empty title="Conversation unavailable" text={error} action={<Button onClick={loadBooking}>Try again</Button>} />;
  if (!booking || !messages) return <div className="p-4"><Skeleton n={2} className="h-24" /></div>;
  const canWrite = enabled && isLiveBooking(booking.status);
  const bubble = (mine) => `max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm ${mine ? 'rounded-br-md bg-ink text-white' : 'rounded-bl-md bg-white text-ink ring-1 ring-inset ring-slate-200'}`;
  return (
    <section aria-label={`Conversation with ${booking.other?.name ?? 'member'}`} className="rm-card flex h-[calc(100dvh-13rem)] min-h-[24rem] flex-col overflow-hidden md:h-[calc(100dvh-11rem)]">
      <header className="border-b border-slate-200 px-4 py-3">
        <h2 className="sr-only">Conversation with {booking.other?.name ?? 'member'}</h2>
        <div className="flex items-center gap-2">
          {onBack ? <button type="button" onClick={onBack} aria-label="All conversations" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-100 lg:hidden"><ArrowLeft className="h-5 w-5" /></button> : null}
          <div className="min-w-0 flex-1"><Person person={booking.other} note={booking.role === 'driver' ? 'Passenger' : 'Driver'} /></div>
          <button type="button" onClick={() => setReporting(true)} aria-label="Report or block" title="Report or block" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><Flag className="h-5 w-5" /></button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-sm"><p className="min-w-0 truncate text-slate-600">{booking.pickup_name} to {booking.drop_name} &middot; {formatDay(booking.departure_at)}, {formatClock(booking.departure_at)}</p><Button to={`/customer/ridemate/bookings/${bookingId}`} variant="secondary" small className="shrink-0">Open booking</Button></div>
      </header>
      {connected ? null : <p role="status" className="flex items-center justify-center gap-2 bg-amber-50 px-4 py-1.5 text-sm font-semibold text-amber-950"><WifiOff className="h-4 w-4" aria-hidden="true" />Reconnecting. New messages may be late.</p>}
      <div ref={list} role="log" aria-live="polite" aria-label="Messages" tabIndex={0} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4">
        {!messages.length && !outbox.length ? <p className="py-6 text-center text-sm text-slate-600">No messages yet. Agree on the exact meeting point here.</p> : null}
        {messages.length === 100 ? <p className="text-center text-sm text-slate-600">Showing the last 100 messages.</p> : null}
        {messages.map((m, i) => {
          const mine = m.sender_id === userId;
          const label = formatDay(m.created_at);
          const first = !i || formatDay(messages[i - 1].created_at) !== label;
          return (
            <div key={m.id}>
              {first ? <p className="py-2 text-center text-xs font-semibold text-slate-600">{label}</p> : null}
              <div className={`flex ${mine ? 'justify-end' : m.created_at > opened ? 'motion-enter' : ''}`}><p className={bubble(mine)}><span className="sr-only">{mine ? 'You: ' : `${booking.other?.name ?? 'Member'}: `}</span><span>{m.body}</span><span className={`mt-0.5 block text-right text-xs ${mine ? 'text-slate-300' : 'text-slate-600'}`}>{formatClock(m.created_at)}</span></p></div>
            </div>
          );
        })}
        {outbox.map((m) => (
          <div key={m.id} className="motion-enter flex flex-col items-end gap-1">
            <p className={`${bubble(true)} ${m.failed ? 'opacity-70' : ''}`}><span>{m.body}</span>{m.failed ? null : <span className="mt-0.5 block text-right text-xs text-slate-300">Sending…</span>}</p>
            {m.failed ? <p role="alert" className="flex flex-wrap items-center justify-end gap-x-2 text-sm text-rose-700">Not sent. {m.failed}<button type="button" onClick={() => retry(m)} className="inline-flex min-h-[40px] items-center gap-1 font-semibold underline"><RotateCw className="h-4 w-4" aria-hidden="true" />Send again</button></p> : null}
          </div>
        ))}
      </div>
      {canWrite ? (
        <footer className="border-t border-slate-200 p-3">
          <div className="rm-scroll -mx-1 mb-2 flex gap-2 overflow-x-auto px-1 py-0.5">{QUICK[booking.role].map((q) => <button key={q} type="button" onClick={() => send(q)} className="rm-chip shrink-0 !min-h-[36px] !font-medium">{q}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2">
            <input aria-label="Message" maxLength={500} autoComplete="off" enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" className="rm-input min-w-0 flex-1" />
            <Button type="submit" disabled={!text.trim()} aria-label="Send message" className="!px-4"><Send className="h-5 w-5" aria-hidden="true" /></Button>
          </form>
        </footer>
      ) : <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 text-sm text-slate-600"><RideStatusBadge status={booking.status} />{enabled ? 'New messages are closed for this booking.' : 'Chat is not open yet.'}</footer>}
      {error ? <div className="p-3"><Failed message={error} onRetry={loadBooking} /></div> : null}
      <Sheet open={reporting} title="Report or block" onClose={() => setReporting(false)}><RideReportForm bookingId={bookingId} canBlock onDone={loadBooking} /></Sheet>
    </section>
  );
}
