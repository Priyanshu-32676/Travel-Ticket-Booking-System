import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2 } from 'lucide-react';
import { useLoad } from '../ridemate/ui';
import { getSavedPassengers, removeSavedPassenger } from '../../services/savedPassengerService';

const GENDER = { male: 'Male', female: 'Female', other: 'Other' };
export default function SavedPassengers() {
  const { loading, data, error, reload } = useLoad(getSavedPassengers);
  const ref = useRef(null);
  const { hash } = useLocation();
  useEffect(() => { if (hash === '#passengers') ref.current?.scrollIntoView?.({ block: 'start' }); }, [hash, loading]);
  async function remove(p) {
    const { error: failed } = await removeSavedPassenger(p.id);
    if (failed) { toast.error(failed); return; }
    toast.success(`${p.fullName} was removed.`); reload();
  }
  return (
    <section ref={ref} id="passengers" aria-labelledby="saved-passengers" className="card-surface scroll-mt-20 p-6">
      <h2 id="saved-passengers" className="text-xl font-semibold text-ink">Saved passengers</h2>
      <p className="mt-1 text-sm text-slate-600">Tick &quot;Keep these passengers&quot; in a booking to add somebody. Only you see this list.</p>
      {loading ? <div className="skeleton mt-4 h-14 rounded-lg" /> : error ? <p role="alert" className="mt-4 text-sm text-red-800">{error}</p> : data.length ? (
        <ul className="mt-4 divide-y divide-slate-200">{data.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block truncate font-semibold text-ink">{p.fullName}</span><span className="text-sm text-slate-600">{p.age} years, {GENDER[p.gender]}</span></span>
            <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.fullName}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button></li>
        ))}</ul>
      ) : <p className="mt-4 text-sm text-slate-600">Nobody is saved yet.</p>}
    </section>
  );
}
