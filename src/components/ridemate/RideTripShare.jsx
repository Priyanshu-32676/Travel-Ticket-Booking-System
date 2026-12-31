import { useCallback, useState } from 'react';
import { Copy, Link2, MessageCircle, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { createTripShare, getEmergencyContacts, getTripShares, revokeTripShare } from '../../services/rideBookingService';
import { ago, formatRideTime } from '../../utils/rideFormat';
import { tripText, whatsAppLink } from '../../utils/rideShare';
import { Button, Failed, Notice, Skeleton, ask, useLoad } from './ui';
import { BRAND } from '../../config/brand';

// The secret part stands after "#", which browsers do not send to any server.
export const tripLink = (token) => `${window.location.origin}/trip#${token}`;

export default function RideTripShare({ booking }) {
  const { loading, data, error, reload } = useLoad(useCallback(() => getTripShares(booking.id), [booking.id]));
  const { data: contacts } = useLoad(getEmergencyContacts);
  const [fresh, setFresh] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(link) {
    try {
      if (navigator.share) await navigator.share({ title: 'My trip', text: `Follow my trip with ${BRAND} RideMate.`, url: link });
      else { await navigator.clipboard.writeText(link); toast.success('Link copied'); }
    } catch { /* the person closed the share sheet: the link stays on the screen */ }
  }
  async function create() {
    setBusy(true);
    const { data: made, error: failed } = await createTripShare(booking.id);
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    const link = tripLink(made.token);
    setFresh(link);
    reload();
  }
  async function stop(share) {
    if (!await ask({ title: 'Stop this link?', text: 'Whoever has it cannot see your trip any more.', confirm: 'Stop link', danger: true })) return;
    const { error: failed } = await revokeTripShare(share.id);
    if (failed) toast.error(failed); else { toast.success('Link stopped'); setFresh(''); }
    reload();
  }

  return (
    <div className="space-y-4 text-sm text-slate-700">
      <p>Anyone with the link sees your first name, the vehicle, the number plate, {booking.role === 'driver' ? 'the route of your ride' : 'your pickup and drop'} and whether the trip has started. The map appears when the driver is at the pickup and shares the position, not before.</p>
      {fresh ? (
        <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
          <label className="block font-semibold text-ink">Your new link<input readOnly value={fresh} onFocus={(e) => e.target.select()} className="rm-input mt-1.5 font-normal" /></label>
          <div className="mt-3 flex flex-wrap gap-2"><Button small icon={Copy} onClick={async () => { try { await navigator.clipboard.writeText(fresh); toast.success('Link copied'); } catch { toast.error('Select the link and copy it.'); } }}>Copy</Button><Button small variant="secondary" icon={Share2} onClick={() => send(fresh)}>Other app</Button></div>
          <p className="mt-2">We cannot show this link again. Make a new one if you lose it.</p>
        </div>
      ) : <Button icon={Link2} busy={busy} onClick={create} className="w-full">Make a trip link</Button>}
      <div>
        <p className="font-semibold text-ink">Send on WhatsApp</p>
        <p>{fresh ? 'Booking number, time, route, vehicle and the link.' : 'Booking number, time, route and vehicle. Make a link first if they should follow the trip.'} WhatsApp opens with the text, and you send it yourself.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(contacts ?? []).map((c) => <Button key={c.id} small variant="secondary" icon={MessageCircle} href={whatsAppLink(tripText(booking, fresh), c.phone)} target="_blank" rel="noopener noreferrer">{c.name}</Button>)}
          <Button small variant="secondary" icon={MessageCircle} href={whatsAppLink(tripText(booking, fresh))} target="_blank" rel="noopener noreferrer">{contacts?.length ? 'Someone else' : 'Choose a person'}</Button>
        </div>
      </div>
      {loading ? <Skeleton n={1} className="h-14" /> : error ? <Failed message={error} onRetry={reload} /> : data.length ? (
        <ul aria-label="Working links" className="divide-y divide-slate-100 border-t border-slate-100">
          {data.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 py-3"><span><span className="block font-semibold text-ink">Made {ago(s.created_at)}</span><span>{s.open_count ? `Opened ${s.open_count} time${s.open_count === 1 ? '' : 's'}` : 'Not opened yet'}. Ends {formatRideTime(s.expires_at)}.</span></span><Button small variant="quiet" className="!text-rose-700" onClick={() => stop(s)}>Stop</Button></li>)}
        </ul>
      ) : null}
      {fresh && data?.length < 5 ? <Button small variant="quiet" busy={busy} onClick={create}>Make another link</Button> : null}
      <Notice>A link ends an hour after your trip. {BRAND} does not watch trips. In danger, call 112.</Notice>
    </div>
  );
}
