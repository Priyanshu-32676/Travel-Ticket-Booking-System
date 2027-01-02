import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSavedPlaces, removePlace, savePlace } from '../../services/ridePlaceService';
import { ask } from './ui';

// One list shared by every location field on the page.
let cache = null;
const listeners = new Set();
async function reload() {
  cache = await getSavedPlaces();
  listeners.forEach((fn) => fn(cache));
}
export function useSavedPlaces(signedIn) {
  const [places, setPlaces] = useState(() => (listeners.size ? cache : null)); // never the last account's list
  useEffect(() => {
    if (!signedIn) { cache = null; setPlaces([]); return undefined; }
    if (!listeners.size) reload();
    listeners.add(setPlaces);
    return () => { listeners.delete(setPlaces); };
  }, [signedIn]);
  return places;
}

export async function askToSavePlace(value, name = '') {
  const label = await ask({ title: 'Save this place', text: value.displayName, input: { label: 'Name', value: name, hint: 'For example Home or College. Only you can see it.', max: 30 }, confirm: 'Save place' });
  if (!label) return;
  const { error } = await savePlace(label, value);
  if (error) toast.error(error);
  else { toast.success('Place saved'); reload(); }
}
export async function askToRemovePlace(place) {
  if (!await ask({ title: `Remove ${place.label}?`, text: 'You can save it again at any time.', confirm: 'Remove', danger: true })) return;
  const { error } = await removePlace(place.id);
  if (error) toast.error(error);
  else reload();
}

export function SavePlaceButton({ value, places, className }) {
  const isSaved = places?.some((p) => Math.abs(p.lat - value?.latitude) < 1e-5 && Math.abs(p.lon - value?.longitude) < 1e-5);
  if (!value?.latitude || !places || isSaved || places.length >= 5) return null;
  return <button type="button" onClick={() => askToSavePlace(value)} className={className}><Star className="h-4 w-4" aria-hidden="true" />Save place</button>;
}
