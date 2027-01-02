import { findPlaces, type Place } from './placeMatch.ts';

// The list of the railway also names places where no passenger gets on: goods sidings, yards, signal cabins, sheds.
const NO_PASSENGERS = /\b(siding|sdg|cabin|goods|yard|shed|depot|plant|cargo|icd|concor|blockhut|block hut|marshalling|berth|food corporation|pvt|ltd|limited)\b|\bm\/s\b/i;

// RailRadar allows showing its stations, not handing out the whole list (its terms, section 7).
// The list stays on the server: one request a month loads it, and an answer holds a few matches.
export function stationFinder(load: () => Promise<Response>) {
  let list: Place[] = [];
  return async (text: unknown): Promise<{ status: number; body: unknown }> => {
    const q = typeof text === 'string' ? text.trim() : '';
    if (q.length < 2 || q.length > 60 || /[\x00-\x1f]/.test(q)) return { status: 400, body: { error: 'INVALID_INPUT' } };
    if (!list.length) {
      const answer = await load();
      const body = await answer.json();
      if (!answer.ok) return { status: answer.status, body };
      if (!Array.isArray(body.data)) return { status: 502, body: { error: 'UPSTREAM_UNAVAILABLE' } };
      // Short names first: "Guntur Jn" stands before "Guntur Town West".
      list = body.data
        .filter((s: unknown) => Array.isArray(s) && /^[A-Z0-9]{1,8}$/.test(s[0]) && typeof s[1] === 'string' && s[1].trim() && !NO_PASSENGERS.test(s[1]))
        .map(([code, name]: [string, string]) => ({ code, name: name.trim().slice(0, 80) }))
        .sort((a: Place, b: Place) => a.name.length - b.name.length);
    }
    return { status: 200, body: { data: findPlaces(list, q).map((s) => [s.code, s.name]) } };
  };
}
