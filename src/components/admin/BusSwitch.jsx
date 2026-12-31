import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import ConfirmDialog from '../common/ConfirmDialog';
import { getServiceSettings, setBusBookings } from '../../services/travelServices';

// Bus booking is prepared but closed. A Super Admin opens it here; the database refuses bus requests while it is off.
export default function BusSwitch() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, error: failed } = await getServiceSettings();
    setState(data);
    setError(failed || '');
  }
  useEffect(() => { load(); }, []);

  async function change() {
    setBusy(true);
    const { data, error: failed } = await setBusBookings(!on);
    setBusy(false);
    setAsking(false);
    if (failed) { toast.error(failed); return; }
    toast.success(data.bus_enabled ? `Bus booking is open. ${data.told} customer(s) will be told.` : 'Bus booking is closed again.');
    load();
  }

  const on = state?.bus_enabled === true;
  return (
    <section className="card-surface space-y-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bus booking</h2>
          <p className="mt-1 text-sm text-slate-600">{on ? 'Open: customers can request bus tickets.' : 'Closed: customers see "Coming soon". Trains and flights are not affected.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label="Bus booking" disabled={!state?.can_change || busy} onClick={() => setAsking(true)} className="switch"><span aria-hidden="true" /></button>
      </div>
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
      {state ? <p className="text-sm text-slate-700"><strong className="text-ink">{state.bus_waiting}</strong> customer(s) asked to be told when it opens.{state.can_change ? '' : ' Only a Super Admin can change this.'}</p> : null}
      <ConfirmDialog
        open={asking}
        title={on ? 'Close bus booking?' : 'Open bus booking?'}
        message={on ? 'No new bus request, quotation or payment is possible. Bookings that are already paid go on.' : 'Before you open it, you need a source you may book from: an agreement with a bus operator or an agent account. Everyone who asked gets a notice and an e-mail.'}
        confirmLabel={on ? 'Close' : 'Open bus booking'}
        onConfirm={change}
        onCancel={() => setAsking(false)}
        busy={busy}
      />
    </section>
  );
}
