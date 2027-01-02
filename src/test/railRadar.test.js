import { describe, expect, it } from 'vitest';
import { railRequest } from '../../supabase/functions/_shared/railradar.ts';

describe('RailRadar endpoint validation', () => {
  it('builds only documented train endpoints and query parameters', () => {
    expect(railRequest('live', { number: '12919', date: '2027-01-03' })).toMatchObject({
      path: '/v1/trains/12919/live', query: 'date=2027-01-03&includeCoordinates=true', ttl: 90,
    });
    expect(railRequest('route', { number: '12919' })).toMatchObject({
      path: '/v1/trains/12919/route', query: 'format=geojson&stops=true',
    });
    expect(railRequest('between', { source: 'ujn', destination: 'indb' }).path)
      .toBe('/v1/trains/between/UJN/INDB');
    expect(railRequest('pnr', { pnr: '1234567890' })).toMatchObject({
      path: '/v1/pnr/1234567890', sensitive: true, ttl: 30,
    });
  });

  it('validates reservation queries and rejects arbitrary paths', () => {
    const input = { number: '12951', source: 'MMCT', destination: 'NDLS', journeyDate: '2027-01-03', classCode: '3A' };
    expect(railRequest('seats', input).query).toBe('source=MMCT&destination=NDLS&journeyDate=2027-01-03&classCode=3A&quotaCode=GN');
    expect(() => railRequest('fare', { ...input, journeyDate: '2027-02-31' })).toThrow('INVALID_INPUT');
    expect(() => railRequest('seats', { ...input, destination: 'MMCT' })).toThrow('INVALID_INPUT');
    expect(() => railRequest('live', { number: '../../secrets' })).toThrow('INVALID_INPUT');
    expect(() => railRequest('pnr', { pnr: '123' })).toThrow('INVALID_INPUT');
    expect(() => railRequest('cancel', {})).toThrow('INVALID_INPUT');
  });
});
