import { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSavedPlaces, removePlace, savePlace, toLocation } from '../../services/ridePlaceService';

// One list shared by every location field on the page.
let cache = null;
const listeners = new Set();
async function reload() {
  cache = await getSavedPlaces();
  listeners.forEach((fn) => fn(cache));
}

export default function RideSavedPlaces({ value, onPick, signedIn }) {
  const [places, setPlaces] = useState(cache ?? []);
  useEffect(() => {
    if (!signedIn) { cache = null; setPlaces([]); return undefined; }
    if (!listeners.size) reload();
    listeners.add(setPlaces);
    return () => { listeners.delete(setPlaces); };
  }, [signedIn]);

  if (!signedIn) return null;
  const isSaved = places.some((p) => Math.abs(p.lat - value?.latitude) < 1e-5 && Math.abs(p.lon - value?.longitude) < 1e-5);

  async function save() {
    const label = window.prompt('Name for this place, such as Home or College:')?.trim();
    if (!label) return;
    const { error } = await savePlace(label.slice(0, 30), value);
    if (error) toast.error(error);
    else { toast.success('Place saved'); reload(); }
  }
  async function remove(p) {
    if (!window.confirm(`Remove "${p.label}"?`)) return;
    const { error } = await removePlace(p.id);
    if (error) toast.error(error);
    else reload();
  }

  return (
    <>
      {value?.latitude && !isSaved && places.length < 5 ? (
        <button type="button" onClick={save} className="inline-flex items-center gap-1 font-semibold text-ink hover:text-action-700"><Star className="h-3.5 w-3.5" aria-hidden="true" /> Save place</button>
      ) : null}
      {!value ? places.map((p) => (
        <span key={p.id} className="inline-flex items-center rounded-full border border-slate-300 bg-white">
          <button type="button" onClick={() => onPick(toLocation(p))} title={p.address} className="py-1 pl-3 pr-1 font-semibold text-ink">{p.label}</button>
          <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.label}`} className="p-1.5 text-slate-600"><X className="h-3 w-3" /></button>
        </span>
      )) : null}
    </>
  );
}
