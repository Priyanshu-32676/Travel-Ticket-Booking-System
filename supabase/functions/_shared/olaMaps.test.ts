import { parseGeoRequest } from './geo.ts';
import { compactOlaAnswer, decodeOlaPolyline, olaUrl } from './olaMaps.ts';

const equal = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
};

Deno.test('uses fixed Ola endpoints and passes waypoints in order', () => {
  const search = olaUrl(parseGeoRequest({ op: 'autocomplete', text: 'Vijayawada' }), 'test');
  equal([search.origin, search.pathname, search.searchParams.get('input')], ['https://api.olamaps.io', '/places/v1/autocomplete', 'vijayawada']);
  const reverse = olaUrl(parseGeoRequest({ op: 'reverse', point: [16.5, 80.6] }), 'test');
  equal([reverse.pathname, reverse.searchParams.get('latlng')], ['/places/v1/reverse-geocode', '16.5,80.6']);
  const route = olaUrl(parseGeoRequest({ op: 'route', waypoints: [[16.5, 80.6], [17, 79], [17.3, 78.4]] }), 'test');
  equal([route.pathname, route.searchParams.get('origin'), route.searchParams.get('waypoints'), route.searchParams.get('destination')],
    ['/routing/v1/directions', '16.5,80.6', '17,79', '17.3,78.4']);
});

Deno.test('normalizes predictions and reverse addresses and rejects invalid places', () => {
  const prediction = { place_id: 'a', description: 'Vijayawada, Andhra Pradesh, India',
    structured_formatting: { main_text: 'Vijayawada' }, geometry: { location: { lat: 16.5, lng: 80.6 } },
    terms: [{ value: 'Vijayawada' }, { value: 'Andhra Pradesh' }, { value: 'India' }] };
  const answer = compactOlaAnswer('autocomplete', { status: 'ok', predictions: [prediction, prediction,
    { ...prediction, geometry: { location: { lat: NaN, lng: 80.6 } } }] });
  equal(answer, { results: [{ displayName: 'Vijayawada', formattedAddress: prediction.description,
    latitude: 16.5, longitude: 80.6, city: 'Vijayawada', district: null, state: 'Andhra Pradesh',
    postcode: null, countryCode: 'in', placeId: 'a', source: 'ola' }] });
  const reverse = compactOlaAnswer('reverse', { status: 'ok', results: [{
    formatted_address: 'Hyderabad, India', name: 'Hyderabad', geometry: { location: { lat: 17.3, lng: 78.4 } },
    address_components: [
      { types: ['locality'], long_name: 'Hyderabad' },
      { types: ['administrative_area_level_1'], long_name: 'Andhra Pradesh' },
      { types: ['postal_code'], long_name: '500001' }, { types: ['country'], long_name: 'India' },
    ],
  }] });
  equal(reverse?.results?.[0]?.state, 'Telangana');
  equal(compactOlaAnswer('autocomplete', { status: 'ZERO_RESULTS' }), { results: [] });
  equal(compactOlaAnswer('autocomplete', { status: 'error' }), null);
});

Deno.test('decodes route geometry and rejects malformed responses', () => {
  const polyline = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  equal(decodeOlaPolyline(polyline), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  equal(decodeOlaPolyline('_'), []);
  equal(decodeOlaPolyline('!'), []);
  const result = compactOlaAnswer('route', { status: 'SUCCESS', routes: [{
    legs: [{ distance: 100, duration: 12 }, { distance: 200, duration: 18 }], overview_polyline: polyline,
  }] });
  equal(result?.route?.distanceMeters, 300);
  equal(result?.route?.durationSeconds, 30);
  equal(result && 'others' in result, false);
  equal(compactOlaAnswer('route', { status: 'SUCCESS', routes: [] }), null);
});

Deno.test('keeps the road Ola suggests first and offers only real other roads', () => {
  const road = (distance: number) => ({ legs: [{ distance, duration: 60 }], overview_polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' });
  // deno-lint-ignore no-explicit-any
  const km = (...m: number[]) => { const a: any = compactOlaAnswer('route', { status: 'SUCCESS', routes: m.map(road) }); return [a.route, ...(a.others ?? [])].map(r => r.distanceMeters); };
  equal(km(20000, 18000, 25000), [20000, 18000, 25000]); // never sorted: a shorter road is not put first
  equal(km(20000, 20100, 31000), [20000]); // the same road, and one half as long again
  equal(km(20000, 21000, 22000, 23000), [20000, 21000, 22000]);
  equal(km(20000, 0), [20000]);
});
