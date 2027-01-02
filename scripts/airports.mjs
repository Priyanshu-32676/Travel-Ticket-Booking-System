// Makes src/data/airports.json from the public domain list of OurAirports:
//   curl -o airports.csv https://davidmegginson.github.io/ourairports-data/airports.csv
//   node scripts/airports.mjs airports.csv
import { readFileSync, writeFileSync } from 'node:fs';

// Names people in India look for, where the list names the village next to the airport.
const CITY = { AJL: 'Aizawl', AYJ: 'Ayodhya', CCJ: 'Kozhikode', DED: 'Dehradun', DEL: 'Delhi', DHM: 'Dharamshala', DXN: 'Noida', GOI: 'Goa Dabolim', GOX: 'Goa Mopa', HDO: 'Hindon', HGI: 'Itanagar', IXB: 'Bagdogra', IXD: 'Prayagraj', IXG: 'Belagavi', IXU: 'Chhatrapati Sambhajinagar', JRG: 'Jharsuguda', JSA: 'Jaisalmer', KJB: 'Kurnool', KQH: 'Kishangarh', KUU: 'Kullu Manali', LUH: 'Ludhiana', BUP: 'Bathinda', MYQ: 'Mysuru', PNY: 'Puducherry', RJA: 'Rajahmundry', RQY: 'Shivamogga', SAG: 'Shirdi', SDW: 'Sindhudurg', SLV: 'Shimla', TCR: 'Thoothukudi', TEZ: 'Tezpur', TNI: 'Satna', UKE: 'Utkela', VDY: 'Vidyanagar' };
const ALSO = { IXB: 'Darjeeling', IXU: 'Aurangabad', KQH: 'Ajmer', HDO: 'Ghaziabad Delhi NCR', DXN: 'Jewar Delhi NCR', GOI: 'Panaji', GOX: 'Panaji', DHM: 'Kangra', SHL: 'Umroi', VDY: 'Ballari Hampi', RQY: 'Shimoga' };
// Small airports of India with regional flights that come and go. Our team looks whether one runs on the day.
const REGIONAL = 'AZH BKB BUP COH CWK DPP HRH IXH IXT IXW IXX KBK LUH PYG RQY RRK RUP SLV SSE SXV TEI TNI VDY ZER'.split(' ');

const rows = []; let row = [''], quoted = false;
const text = readFileSync(process.argv[2], 'utf8');
for (let i = 0; i < text.length; i += 1) {
  const c = text[i];
  if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (text[i + 1] === '"') { row[row.length - 1] += c; i += 1; } else quoted = false; } else if (c === '"') quoted = true; else if (c === ',') row.push(''); else if (c === '\n') { rows.push(row); row = ['']; } else if (c !== '\r') row[row.length - 1] += c;
}
const [head, ...lines] = rows;
const country = new Intl.DisplayNames('en', { type: 'region' });
const size = { large_airport: 0, medium_airport: 1, small_airport: 2 };
const list = lines.map((l) => Object.fromEntries(head.map((h, i) => [h, (l[i] ?? '').trim()])))
  .filter((a) => /^[A-Z]{3}$/.test(a.iata_code) && a.type in size && (a.scheduled_service === 'yes' || (a.iso_country === 'IN' && REGIONAL.includes(a.iata_code))))
  .sort((a, b) => (b.iso_country === 'IN') - (a.iso_country === 'IN') || size[a.type] - size[b.type] || a.iata_code.localeCompare(b.iata_code))
  .map((a) => {
    const india = a.iso_country === 'IN';
    const name = a.name.replace(/\s+/g, ' ').replace(/ \/ .*$/, '').replace(/, Chorhata, REWA$/, '');
    const city = (india && CITY[a.iata_code]) || a.municipality.replace(/\s*\(.*$/, '') || name.replace(/ (International |Regional |Municipal )?Airport.*$/i, '');
    const also = india ? [a.municipality !== city ? a.municipality : '', ALSO[a.iata_code] ?? ''].join(' ').trim() : '';
    return [a.iata_code, city, name, india ? '' : country.of(a.iso_country), ...(also ? [also] : [])];
  });
if (list.length < 3000) throw new Error(`only ${list.length} airports: is this the whole list?`);
writeFileSync('src/data/airports.json', `[\n${list.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`);
console.log(list.length, 'airports,', list.filter((a) => !a[3]).length, 'in India');
