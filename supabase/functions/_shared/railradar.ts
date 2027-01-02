// Only these documented RailRadar GET endpoints may be called.
const trainPattern = /^[0-9A-Za-z _/-]{1,20}$/;
const stationPattern = /^[A-Z0-9]{2,8}$/;
const classes = new Set(['1A','2A','3A','3E','CC','EC','EA','FC','SL','2S','VS','CH','SH','VC','EV']);
const quotas = new Set(['GN','TQ','PT','LD','DF','FT','SS','YU','DP','HP','PH']);

export function railRequest(operation: string, input: Record<string, unknown>) {
  const value = (key: string) => typeof input[key] === 'string' ? (input[key] as string).trim() : '';
  const number = value('number');
  const train = () => {
    if (!trainPattern.test(number) || number === '.' || number === '..') throw new Error('INVALID_INPUT');
    return encodeURIComponent(number.toUpperCase());
  };
  const station = (key: string) => {
    const code = value(key).toUpperCase();
    if (!stationPattern.test(code)) throw new Error('INVALID_INPUT');
    return code;
  };
  const date = (key: string, optional = false) => {
    const d = value(key);
    if (optional && !d) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d) throw new Error('INVALID_INPUT');
    return d;
  };
  let path = '';
  const query = new URLSearchParams();
  let ttl = 86400;
  switch (operation) {
    case 'search': {
      const q = value('query');
      if (q.length < 2 || q.length > 100 || /[\x00-\x1f]/.test(q)) throw new Error('INVALID_INPUT');
      path = '/v1/lookup/search/trains';
      query.set('q', q); query.set('limit', '10'); ttl = 86400;
      break;
    }
    case 'live': {
      path = '/v1/trains/' + train() + '/live';
      const d = date('date', true);
      if (d) query.set('date', d);
      query.set('includeCoordinates', 'true');
      ttl = 90;
      break;
    }
    case 'schedule': path = '/v1/trains/' + train(); break;
    case 'route':
      path = '/v1/trains/' + train() + '/route';
      query.set('format', 'geojson'); query.set('stops', 'true'); break;
    case 'coaches': path = '/v1/trains/' + train() + '/coaches'; break;
    case 'delay': path = '/v1/trains/' + train() + '/delay'; ttl = 21600; break;
    case 'exceptions': {
      path = '/v1/trains/exceptions';
      const type = value('type');
      if (type && !['cancelled','diverted','rescheduled','partially_cancelled','partial_source','partial_destination'].includes(type)) throw new Error('INVALID_INPUT');
      if (type) query.set('type', type);
      ttl = 300; break;
    }
    case 'between': {
      const from = station('source'), to = station('destination');
      if (from === to) throw new Error('INVALID_INPUT');
      path = '/v1/trains/between/' + from + '/' + to; ttl = 3600; break;
    }
    // Every station with its code. Only for the server itself: see stations.ts.
    case 'all_stations': path = '/v1/legacy/stations/all-kvs'; ttl = 2592000; break;
    case 'pnr': {
      const pnr = value('pnr');
      if (!/^\d{10}$/.test(pnr)) throw new Error('INVALID_INPUT');
      path = '/v1/pnr/' + pnr; ttl = 30; break;
    }
    case 'seats':
    case 'fare': {
      path = '/v1/trains/' + train() + '/' + operation;
      const from = station('source'), to = station('destination');
      const cls = value('classCode').toUpperCase(), quota = (value('quotaCode') || 'GN').toUpperCase();
      if (from === to || !classes.has(cls) || !quotas.has(quota)) throw new Error('INVALID_INPUT');
      query.set('source', from); query.set('destination', to);
      query.set('journeyDate', date('journeyDate')); query.set('classCode', cls); query.set('quotaCode', quota);
      ttl = operation === 'seats' ? 120 : 3600;
      break;
    }
    default: throw new Error('INVALID_INPUT');
  }
  return { path, query: query.toString(), ttl, sensitive: operation === 'pnr' };
}

export async function requestHash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

// One atomic Redis operation handles cache lookup, cross-instance single flight and budgets.
export const reserveScript = `
local cached = redis.call('GET', KEYS[1])
if cached then
  local entry = cjson.decode(cached)
  if tonumber(ARGV[1]) - entry.at < tonumber(ARGV[2]) then return {'hit', cached} end
end
if redis.call('EXISTS', KEYS[2]) == 1 then return {'wait', cached or ''} end
local month = tonumber(redis.call('GET', KEYS[3]) or '0')
local minute = tonumber(redis.call('GET', KEYS[4]) or '0')
local remaining = redis.call('GET', KEYS[5])
if month >= 500 or minute >= 30 or (remaining and tonumber(remaining) <= 0) then
  return {'limit', cached or ''}
end
if #KEYS >= 7 then
  local publicMonth = tonumber(redis.call('GET', KEYS[6]) or '0')
  local publicMinute = tonumber(redis.call('GET', KEYS[7]) or '0')
  if publicMonth >= 50 or publicMinute >= 3 then return {'limit', cached or ''} end
  redis.call('INCR', KEYS[6]); redis.call('EXPIRE', KEYS[6], 3456000)
  redis.call('INCR', KEYS[7]); redis.call('EXPIRE', KEYS[7], 120)
end
redis.call('SET', KEYS[2], ARGV[3], 'EX', 20)
redis.call('INCR', KEYS[3]); redis.call('EXPIRE', KEYS[3], 3456000)
redis.call('INCR', KEYS[4]); redis.call('EXPIRE', KEYS[4], 120)
if remaining then redis.call('DECR', KEYS[5]) end
return {'fetch', cached or ''}
`;

export const finishScript = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
if ARGV[2] ~= '' then redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3])) end
if ARGV[4] ~= '' then
  local old = redis.call('GET', KEYS[3])
  local value = tonumber(ARGV[4])
  if old then value = math.min(tonumber(old), value) end
  redis.call('SET', KEYS[3], value, 'EX', 3456000)
end
redis.call('DEL', KEYS[2])
return 1
`;
