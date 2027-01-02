import { findPlaces } from '../../supabase/functions/_shared/placeMatch.ts';
import { PLACES } from './places';

// The stations people ask for most. They are here at once; all others come from the server (railradar_public).
const MAIN = `NDLS New Delhi|DLI Old Delhi Jn|NZM Hazrat Nizamuddin|ANVT Anand Vihar Terminal|DEE Delhi Sarai Rohilla|CSMT Mumbai CSMT|MMCT Mumbai Central|BDTS Bandra Terminus|LTT Lokmanya Tilak Terminus|PNVL Panvel|KYN Kalyan Jn|TNA Thane|PUNE Pune Jn|NK Nashik Road|SUR Solapur Jn|NGP Nagpur Jn
SBC KSR Bengaluru|YPR Yesvantpur Jn|SMVB SMVT Bengaluru|MYS Mysuru Jn|UBL Hubballi Jn|MAS MGR Chennai Central|MS Chennai Egmore|TBM Tambaram|CBE Coimbatore Jn|MDU Madurai Jn|TPJ Tiruchirappalli Jn|SA Salem Jn|ED Erode Jn|RMM Rameswaram|CAPE Kanniyakumari|PDY Puducherry
SC Secunderabad Jn|HYB Hyderabad Deccan|KCG Kacheguda|WL Warangal|KZJ Kazipet Jn|BZA Vijayawada Jn|VSKP Visakhapatnam Jn|GNT Guntur Jn|TEL Tenali Jn|TPTY Tirupati|RJY Rajahmundry|NLR Nellore|OGL Ongole
TVC Thiruvananthapuram Central|ERS Ernakulam Jn|CLT Kozhikode|TCR Thrissur|MAQ Mangaluru Central|MAO Madgaon Jn|VSG Vasco da Gama
HWH Howrah Jn|SDAH Sealdah|KOAA Kolkata|NJP New Jalpaiguri|BBS Bhubaneswar|CTC Cuttack|PURI Puri|TATA Tatanagar Jn|RNC Ranchi|DHN Dhanbad Jn|PNBE Patna Jn|GAYA Gaya Jn|MFP Muzaffarpur Jn|DBG Darbhanga Jn|GHY Guwahati|DBRG Dibrugarh|AGTL Agartala|SCL Silchar
LKO Lucknow Charbagh|CNB Kanpur Central|PRYJ Prayagraj Jn|BSB Varanasi Jn|DDU Pt Deen Dayal Upadhyaya Jn|GKP Gorakhpur Jn|AGC Agra Cantt|MTJ Mathura Jn|VGLJ Virangana Lakshmibai Jhansi|GWL Gwalior Jn|BPL Bhopal Jn|RKMP Rani Kamlapati|INDB Indore Jn|UJN Ujjain Jn|JBP Jabalpur|R Raipur Jn|BSP Bilaspur Jn
ADI Ahmedabad Jn|BRC Vadodara Jn|ST Surat|RJT Rajkot Jn|JP Jaipur Jn|JU Jodhpur Jn|UDZ Udaipur City|KOTA Kota Jn|AII Ajmer Jn|BKN Bikaner Jn|JSM Jaisalmer|ASR Amritsar Jn|LDH Ludhiana Jn|JUC Jalandhar City|CDG Chandigarh|UMB Ambala Cantt|JAT Jammu Tawi|SVDK SMVD Katra|SINA Srinagar|DDN Dehradun|HW Haridwar Jn|YNRK Yog Nagari Rishikesh`;
const CITY = { DLI: 'Delhi', CSMT: 'Mumbai', SBC: 'Bengaluru', SMVB: 'Bengaluru', MAS: 'Chennai', MS: 'Chennai', SC: 'Hyderabad', KCG: 'Hyderabad', HYB: 'Nampally', YPR: 'Bengaluru', HWH: 'Kolkata', SDAH: 'Kolkata', NZM: 'Delhi', ANVT: 'Delhi', NDLS: 'Delhi', BDTS: 'Mumbai', LTT: 'Mumbai', TBM: 'Chennai', ERS: 'Kochi', MAO: 'Goa', VSG: 'Goa', TATA: 'Jamshedpur', NJP: 'Siliguri', YNRK: 'Rishikesh', VGLJ: 'Jhansi', DDU: 'Mughalsarai' };
export const STATIONS = MAIN.split(/[|\n]/).map((s) => { const [, code, name] = /^(\S+) (.+)$/.exec(s); return { code, name, city: CITY[code] }; });
const CITIES = PLACES.map((name) => ({ name }));
const AIRPORTS = [['DEL', 'Delhi'], ['BOM', 'Mumbai'], ['BLR', 'Bengaluru'], ['HYD', 'Hyderabad'], ['MAA', 'Chennai'], ['CCU', 'Kolkata'], ['VGA', 'Vijayawada'], ['VTZ', 'Visakhapatnam'], ['PNQ', 'Pune'], ['GOI', 'Goa Dabolim']].map(([code, name]) => ({ code, name }));
const byCode = (codes) => codes.map((c) => STATIONS.find((s) => s.code === c));

// train: stations, flight: airports, bus: cities. Every field stays free text: the lists only help.
export const KINDS = {
  train: { hint: 'City or station', ask: 'Station name or code', found: 'Stations', popular: byCode(['NDLS', 'CSMT', 'SBC', 'SC', 'MAS', 'BZA', 'VSKP', 'HWH', 'PUNE', 'TPTY']), title: 'Popular stations' },
  flight: { hint: 'City or airport', ask: 'City, airport or code', found: 'Airports', popular: AIRPORTS, title: 'Popular airports' },
  bus: { hint: 'City', ask: 'City', found: 'Places', popular: CITIES.filter((c) => ['Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Vijayawada', 'Visakhapatnam', 'Pune'].includes(c.name)), title: 'Popular cities' },
};
export const placeText = (p) => (p.code ? `${p.name} (${p.code})` : p.name);

let airports = null;
async function allAirports() {
  airports ??= import('../data/airports.json').then((m) => m.default.map(([code, name, airport, land, also]) => ({ code, name, abroad: Boolean(land), detail: [airport, land].filter(Boolean).join(', '), also: [airport, land, also].filter(Boolean).join(' ') })));
  try { return await airports; } catch { airports = null; return AIRPORTS; } // the file did not arrive: ask again with the next letter
}

const asked = new Map();
async function moreStations(text) {
  const q = text.toLowerCase();
  if (asked.has(q)) return asked.get(q);
  const { requestRailRadar } = await import('../services/railRadarService');
  const { data } = await requestRailRadar('stations', { query: q }, true);
  if (!Array.isArray(data)) return [];
  const list = data.map(([code, name]) => ({ code, name }));
  asked.set(q, list);
  return list;
}

// What is known at once, and a promise with the complete answer.
export const quickPlaces = (kind, text) => (kind === 'bus' ? findPlaces(CITIES, text) : kind === 'train' ? findPlaces(STATIONS, text) : []);
export async function searchPlaces(kind, text) {
  const here = quickPlaces(kind, text);
  if (kind === 'flight') return findPlaces(await allAirports(), text);
  if (kind === 'bus' || text.trim().length < 2) return here;
  const more = await moreStations(text.trim().slice(0, 60));
  return findPlaces([...here, ...more.filter((m) => !here.some((h) => h.code === m.code))], text);
}
