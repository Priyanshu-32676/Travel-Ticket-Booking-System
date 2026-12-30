import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { sendRideMessage } from '../../services/rideBookingService';
import { formatRideTime } from '../../utils/rideFormat';

const QUICK = ['I am at the pickup point', 'I will be 5 minutes late', 'Please share a landmark'];

export default function RideChat({ bookingId, messages, userId, enabled, onSent }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  async function send(body) {
    if (!body.trim() || busy) return;
    setBusy(true);
    const { error: err } = await sendRideMessage(bookingId, body);
    setBusy(false);
    setError(err || '');
    if (!err) { setText(''); onSent(); }
  }

  return (
    <section className="card-surface p-5" aria-label="Chat">
      <h2 className="text-base font-bold text-ink">Chat</h2>
      <div ref={listRef} role="log" aria-live="polite" className="mt-3 max-h-72 space-y-2 overflow-y-auto">
        {messages.length === 0 ? <p className="text-sm text-slate-600">No messages yet.</p> : messages.map((m) => (
          <div key={m.id} className={`flex ${m.sender_id === userId ? 'justify-end' : ''}`}>
            <div className={`max-w-[80%] break-words rounded-2xl px-3 py-2 text-sm ${m.sender_id === userId ? 'bg-ink text-white' : 'bg-slate-100 text-ink'}`}>
              {m.body}
              <div className={`mt-0.5 text-[11px] ${m.sender_id === userId ? 'text-slate-300' : 'text-slate-600'}`}>{formatRideTime(m.created_at)}</div>
            </div>
          </div>
        ))}
      </div>
      {enabled ? (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK.map((q) => <button key={q} type="button" disabled={busy} onClick={() => send(q)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50">{q}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="mt-3 flex gap-2">
            <input aria-label="Message" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" className="field-input min-w-0 flex-1" />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Send message" className="btn-primary px-4"><Send className="h-4 w-4" /></button>
          </form>
          {error ? <p role="alert" className="field-error mt-2">{error}</p> : null}
        </>
      ) : <p className="mt-3 text-sm text-slate-600">New messages are closed for this booking.</p>}
    </section>
  );
}
