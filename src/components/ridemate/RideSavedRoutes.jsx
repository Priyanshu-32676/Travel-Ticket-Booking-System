import { useEffect, useState } from 'react';
import { Route } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSavedRoutes, removeRoute, saveRoute } from '../../services/rideSavedRouteService';
import { ask } from './ui';

let cache = null;
const listeners = new Set();
async function reload() {
  cache = await getSavedRoutes();
  listeners.forEach((fn) => fn(cache));
}
export function useSavedRoutes(signedIn) {
  const [routes, setRoutes] = useState(() => (listeners.size ? cache : null)); // never the last account's list
  useEffect(() => {
    if (!signedIn) { cache = null; setRoutes([]); return undefined; }
    if (!listeners.size) reload();
    listeners.add(setRoutes);
    return () => { listeners.delete(setRoutes); };
  }, [signedIn]);
  return routes;
}
export async function askToSaveRoute(from, to) {
  const label = await ask({ title: 'Save this route', text: `${from.displayName} to ${to.displayName}`, input: { label: 'Name', hint: 'For example Home to college. Only you can see it. You can save 5.', max: 40 }, confirm: 'Save route' });
  if (!label) return;
  const { error } = await saveRoute(label, from, to);
  if (error) toast.error(error);
  else { toast.success('Route saved'); reload(); }
}
export async function askToRemoveRoute(route) {
  if (!await ask({ title: `Remove ${route.label}?`, text: 'You can save it again at any time.', confirm: 'Remove', danger: true })) return;
  const { error } = await removeRoute(route.id);
  if (error) toast.error(error);
  else reload();
}

// One tap fills both places.
export default function RideSavedRoutes({ signedIn, onPick }) {
  const routes = useSavedRoutes(signedIn);
  if (!routes?.length) return null;
  return (
    <div role="group" aria-label="Saved routes" className="rm-scroll -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5">
      {routes.map((r) => <button key={r.id} type="button" title={`${r.from.displayName} to ${r.to.displayName}`} onClick={() => onPick(r)} className="rm-chip shrink-0"><Route className="h-4 w-4 text-slate-500" aria-hidden="true" />{r.label}</button>)}
    </div>
  );
}
