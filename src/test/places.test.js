import { describe, expect, it, vi } from 'vitest';
import airports from '../data/airports.json';
import { railRequest } from '../../supabase/functions/_shared/railradar.ts';
import { stationFinder } from '../../supabase/functions/_shared/stations.ts';
import { findPlaces } from '../../supabase/functions/_shared/placeMatch.ts';
import { KINDS, STATIONS, placeText, searchPlaces } from '../utils/placeSearch';
import { requestRailRadar } from '../services/railRadarService';

vi.mock('../services/railRadarService', () => ({ requestRailRadar: vi.fn() }));
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status });
const ROWS = [['GNTW', 'Guntur Town West'], ['GNT', 'Guntur Jn'], ['MALK', 'Malkajgiri'], ['BNC', 'Bangalore Cantt'], ['R', 'Raipur Jn'], ['bad code', 'Nowhere'], ['XX', ''], null];

describe('stations and airports', () => {
  it('finds by code first, then by the beginning of the name, and knows old and new names', () => {
    expect(findPlaces(STATIONS, 'bza')[0]).toMatchObject({ code: 'BZA', name: 'Vijayawada Jn' });
    expect(findPlaces(STATIONS, 'ST')[0].name).toBe('Surat');
    expect(findPlaces(STATIONS, 'vijay').map(placeText)).toEqual(['Vijayawada Jn (BZA)']);
    expect(findPlaces(STATIONS, 'bangalore').map((s) => s.code)).toContain('SBC');
    expect(findPlaces(STATIONS, 'allahabad')[0].code).toBe('PRYJ');
    expect(findPlaces(STATIONS, 'delhi')[0].code).toBe('NDLS');
    expect(findPlaces(STATIONS, '  ')).toEqual([]);
  });
  it('has every code once', () => {
    for (const list of [STATIONS.map((s) => s.code), airports.map((a) => a[0])]) expect(new Set(list).size).toBe(list.length);
    for (const s of STATIONS) expect(s.code).toMatch(/^[A-Z]{1,5}$/);
    for (const a of airports) { expect(a[0]).toMatch(/^[A-Z]{3}$/); expect(a[1]).toBeTruthy(); expect(a[2]).toBeTruthy(); }
    expect(airports.length).toBeGreaterThan(3900);
    expect(airports.filter((a) => !a[3]).length).toBeGreaterThan(130);
    for (const p of KINDS.flight.popular) expect(airports.find((a) => a[0] === p.code)[1]).toBe(p.name);
    for (const p of KINDS.train.popular) expect(p).toBeTruthy();
  });
  it('finds an airport by city, code, name and country', async () => {
    const first = async (q) => (await searchPlaces('flight', q)).map((a) => a.code);
    expect((await first('hyderabad'))[0]).toBe('HYD');
    expect((await first('dxb'))[0]).toBe('DXB');
    expect(await first('goa')).toEqual(expect.arrayContaining(['GOI', 'GOX']));
    expect((await first('goa'))[0]).not.toBe('GOA'); // Genoa
    expect(await first('heathrow')).toContain('LHR');
    expect((await first('thailand')).length).toBeGreaterThan(3);
    expect((await first('cochin'))[0]).toBe('COK');
  });
  it('asks the server for the other stations and keeps going without it', async () => {
    requestRailRadar.mockResolvedValueOnce({ data: [['GNTW', 'Guntur West Cabin'], ['GNT', 'Guntur Jn']] });
    expect((await searchPlaces('train', 'guntur')).map((s) => s.code)).toEqual(['GNT', 'GNTW']);
    expect(requestRailRadar).toHaveBeenCalledWith('stations', { query: 'guntur' }, true);
    await searchPlaces('train', 'Guntur');
    expect(requestRailRadar).toHaveBeenCalledTimes(1);
    requestRailRadar.mockResolvedValueOnce({ error: 'The train service cache is unavailable.' });
    expect((await searchPlaces('train', 'agra')).map((s) => s.code)).toEqual(['AGC']);
  });
});

describe('the station list on the server', () => {
  it('leaves out the places of goods trains and puts whole words first', async () => {
    const find = stationFinder(async () => answer({ data: [['AGAE', 'Agradwip'], ['AF', 'Agra Fort'], ['JABA', 'Yamuna Bridge (Agra) Cabin'], ['VZP', 'Visakhapatnam Port'],
      ['WAT', 'Visakhapatnam Electric Loco Shed'], ['VSPV', 'M/S Vizag Sea Port Pvt Ltd'], ['CNGT', 'Guntur CONCOR Siding'], ['SED', 'Shedbal'], ['LTD', 'Lathidad'], ['ANVT', 'Anand Vihar Terminal'], ['NAL', 'Nal Halt']] }));
    expect((await find('agra')).body.data.map((s) => s[0])).toEqual(['AF', 'AGAE']);
    expect((await find('vizag')).body.data.map((s) => s[0])).toEqual(['VZP']);
    expect((await find('guntur')).body.data).toEqual([]);
    for (const [q, code] of [['shedbal', 'SED'], ['ltd', 'LTD'], ['anand vihar', 'ANVT'], ['nal', 'NAL']]) expect((await find(q)).body.data[0][0]).toBe(code);
  });
  it('loads the list once and hands out a few matches only', async () => {
    const load = vi.fn(async () => answer({ data: ROWS }));
    const find = stationFinder(load);
    expect(await find('guntur')).toEqual({ status: 200, body: { data: [['GNT', 'Guntur Jn'], ['GNTW', 'Guntur Town West']] } });
    expect((await find('bengaluru')).body.data).toEqual([['BNC', 'Bangalore Cantt']]);
    expect((await find('nowhere')).body.data).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
    const many = stationFinder(async () => answer({ data: Array.from({ length: 500 }, (_, i) => [`A${i}`, `Agra ${i}`]) }));
    expect((await many('agra')).body.data).toHaveLength(8);
  });
  it('refuses a wrong question and passes on a fault, then tries again', async () => {
    const load = vi.fn().mockResolvedValueOnce(answer({ error: 'QUOTA_LIMIT' }, 429)).mockResolvedValueOnce(answer({ data: ROWS }));
    const find = stationFinder(load);
    for (const q of ['a', '', null, {}, 'x'.repeat(61), 'a\nb']) expect((await find(q)).status).toBe(400);
    expect(load).not.toHaveBeenCalled();
    expect(await find('guntur')).toEqual({ status: 429, body: { error: 'QUOTA_LIMIT' } });
    expect((await find('guntur')).status).toBe(200);
  });
  it('names the documented address of the list', () => {
    expect(railRequest('all_stations', {})).toMatchObject({ path: '/v1/legacy/stations/all-kvs', query: '', sensitive: false });
  });
});
