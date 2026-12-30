import { isSupabaseConfigured, supabase } from '../lib/supabase';

const pending = new Map();
const messages = {
  UNAUTHORIZED: 'The train provider key is invalid. Please contact the administrator.',
  PROVIDER_FORBIDDEN: 'The train provider has denied access. Please contact the administrator.',
  FUNCTION_NOT_DEPLOYED: 'The public train service is not deployed yet. Please contact the administrator.',
  LIVE_DATA_UNAVAILABLE: 'Live location is unavailable for this train or date.',
  HISTORICAL_NOT_INCLUDED: 'This date is outside the available live tracking history.',
  AUTH_REQUIRED: 'Please sign in again.',
  FORBIDDEN: 'You do not have access to this enquiry.',
  INVALID_INPUT: 'Check the enquiry details and try again.',
  NOT_FOUND: 'No matching train or enquiry was found.',
  TRAIN_NOT_RUNNING: 'This train does not run on the selected date.',
  QUOTA_LIMIT: 'The RailRadar request limit has been reached. Please try again later.',
  REQUEST_IN_PROGRESS: 'This enquiry is already loading. Please try again shortly.',
  SERVICE_NOT_CONFIGURED: 'RailRadar has not been configured yet.',
  CACHE_UNAVAILABLE: 'The train service cache is unavailable. Please try again later.',
  UPSTREAM_UNAVAILABLE: 'RailRadar is currently unavailable or the enquiry is not included in your plan.',
};

export function requestRailRadar(operation, params = {}, publicAccess = false) {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve({ error: 'Train services are not configured.' });
  const key = JSON.stringify([publicAccess, operation, Object.entries(params).sort(([a], [b]) => a.localeCompare(b))]);
  if (pending.has(key)) return pending.get(key);
  const request = (async () => {
    try {
      const { data, error } = await supabase.functions.invoke(publicAccess ? 'railradar_public' : 'railradar', { body: { operation, params } });
      let code = data?.error;
      if (error?.context?.json) {
        try {
          const body = await error.context.json();
          code = typeof body?.error === 'string' ? body.error : body?.error?.code || body?.code;
          if (error.context.status === 404 && body?.code === 'NOT_FOUND') code = 'FUNCTION_NOT_DEPLOYED';
        } catch { /* Use the fallback. */ }
      }
      if (error || code || !data) {
        const status = error?.context?.status;
        const fallback = status === 401 ? 'Please sign in again.'
          : status === 403 ? 'You do not have access to this enquiry.'
          : status === 404 ? 'The train service could not be found. Please contact the administrator.'
          : 'Unable to load train information. Please try again.';
        return { error: messages[code] || fallback };
      }
      return { ...data, error: null };
    } catch {
      return { error: 'Unable to connect to train services. Please try again.' };
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, request);
  return request;
}
