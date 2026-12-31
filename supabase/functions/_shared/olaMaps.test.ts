import { parseGeoRequest } from './geo.ts';
import { compactOlaAnswer, decodeOlaPolyline, joinRoutes, olaRequests, olaUrl } from './olaMaps.ts';

const equal = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
};

Deno.test('uses fixed Ola endpoints and asks for the parts of a route in order', () => {
  const search = olaUrl(parseGeoRequest({ op: 'autocomplete', text: 'Vijayawada' }), 'test');
  equal([search.origin, search.pathname, search.searchParams.get('input')], ['https://api.olamaps.io', '/places/v1/autocomplete', 'vijayawada']);
  const reverse = olaUrl(parseGeoRequest({ op: 'reverse', point: [16.5, 80.6] }), 'test');
  equal([reverse.pathname, reverse.searchParams.get('latlng')], ['/places/v1/reverse-geocode', '16.5,80.6']);
  const ride = parseGeoRequest({ op: 'route', waypoints: [[16.5, 80.6], [17, 79], [17.3, 78.4]] });
  const parts = olaRequests(ride).map((r) => olaUrl(r, 'test'));
  equal(parts.map((u) => [u.pathname, u.searchParams.get('origin'), u.searchParams.get('destination'), u.searchParams.get('alternatives')]),
    [['/routing/v1/directions', '16.5,80.6', '17,79', 'true'], ['/routing/v1/directions', '17,79', '17.3,78.4', 'true']]);
  equal(ride.credits, parts.length);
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
  equal(compactOlaAnswer('route', { status: 'SUCCESS', routes: [] }), null);
});

Deno.test('takes the shortest way that is not much slower, and adds the parts of a ride with stops', () => {
  const way = (distance: number, duration: number) => ({ legs: [{ distance, duration }], overview_polyline: '_p~iF~ps|U_ulLnnqC' });
  const pick = (...routes: unknown[]) => compactOlaAnswer('route', { status: 'SUCCESS', routes })?.route?.distanceMeters;
  equal(pick(way(306800, 19440), way(273100, 17580)), 273100);
  equal(pick(way(306800, 17580), way(273100, 19200)), 273100);
  equal(pick(way(306800, 17580), way(250000, 25000)), 306800); // short, but far too slow
  equal(pick({ legs: [] }, way(5000, 600)), 5000);
  const a = compactOlaAnswer('route', { status: 'SUCCESS', routes: [way(100, 10)] })!, b = compactOlaAnswer('route', { status: 'SUCCESS', routes: [way(200, 20)] })!;
  const all = joinRoutes([a, b] as Parameters<typeof joinRoutes>[0]).route;
  equal([all.distanceMeters, all.durationSeconds, all.coordinates.length > 1], [300, 30, true]);
});
