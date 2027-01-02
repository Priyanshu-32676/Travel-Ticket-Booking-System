// Finds a station, an airport or a city by its name or its code. Used by the website and by railradar_public.
// city: where a station stands, when its name does not say it. also: other words to find it by. abroad: its code comes after our own names.
export type Place = { code?: string; name: string; city?: string; also?: string; abroad?: boolean };

// Old and new names of the same place. Lists of stations use both.
const SAME = [
  ['bangalore', 'bengaluru'], ['bombay', 'mumbai'], ['madras', 'chennai'], ['calcutta', 'kolkata'], ['vizag', 'visakhapatnam'],
  ['trichy', 'tiruchirappalli'], ['trivandrum', 'thiruvananthapuram'], ['cochin', 'kochi'], ['baroda', 'vadodara'],
  ['allahabad', 'prayagraj'], ['banaras', 'varanasi'], ['benares', 'varanasi'], ['mysore', 'mysuru'], ['mangalore', 'mangaluru'],
  ['calicut', 'kozhikode'], ['pondicherry', 'puducherry'], ['gauhati', 'guwahati'], ['poona', 'pune'], ['hubli', 'hubballi'],
  ['belgaum', 'belagavi'], ['gulbarga', 'kalaburagi'], ['tuticorin', 'thoothukudi'], ['faizabad', 'ayodhya'],
  ['rajahmundry', 'rajamahendravaram'], ['cuddapah', 'kadapa'], ['simla', 'shimla'], ['mughalsarai', 'deen dayal'], ['habibganj', 'rani kamlapati'],
];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function place(p: Place, q: string) {
  if (p.code?.toLowerCase() === q) return p.abroad ? 1.5 : 0;
  const name = plain(p.name);
  const city = p.city ? plain(p.city) : '';
  // The whole word before the beginning of a longer one: "Agra Fort" before "Agradwip".
  if (`${name} `.startsWith(`${q} `) || `${city} `.startsWith(`${q} `)) return 1;
  if (name.startsWith(q) || city.startsWith(q)) return 1.2;
  if (` ${name}`.includes(` ${q}`)) return 2;
  return p.also && ` ${plain(p.also)}`.includes(` ${q}`) ? 3 : 9;
}

export function findPlaces<T extends Place>(list: T[], text: string, limit = 8): T[] {
  const typed = plain(text);
  if (!typed) return [];
  const asked = [typed];
  if (typed.length > 3) {
    for (const [a, b] of SAME) {
      if (a.startsWith(typed) || typed.startsWith(a)) asked.push(typed.length > a.length ? typed.replace(a, b) : b);
      if (b.startsWith(typed) || typed.startsWith(b)) asked.push(typed.length > b.length ? typed.replace(b, a) : a);
    }
  }
  const found: [number, number, T][] = [];
  list.forEach((p, i) => { const s = Math.min(...asked.map((q) => place(p, q))); if (s < 9) found.push([s, i, p]); });
  return found.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((f) => f[2]);
}
