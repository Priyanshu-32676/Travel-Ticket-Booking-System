export function getDefaultFutureIST(offsetMinutes = 30, nowMs = Date.now()) {
  const target = new Date(nowMs + offsetMinutes * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

export function isDepartureInPastIST(dateStr, timeStr, nowMs = Date.now()) {
  if (!dateStr || !timeStr) return true;
  const depMs = new Date(`${dateStr}T${timeStr}:00+05:30`).getTime();
  if (Number.isNaN(depMs)) return true;
  return depMs <= nowMs;
}

export function formatISTDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return 'Not set';
  const d = new Date(`${dateStr}T${timeStr}:00+05:30`);
  if (Number.isNaN(d.getTime())) return 'Not set';
  const datePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart}, ${timePart} IST`;
}

export function computeEstimatedArrivalIST(dateStr, timeStr, durationSeconds) {
  if (!dateStr || !timeStr || !durationSeconds) return null;
  const depMs = new Date(`${dateStr}T${timeStr}:00+05:30`).getTime();
  if (Number.isNaN(depMs)) return null;
  const arr = new Date(depMs + durationSeconds * 1000);
  const arrDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(arr);
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(arr);
  return {
    isNextDay: arrDate !== dateStr,
    fullLabel: `${formatted} IST${arrDate !== dateStr ? ' (Next day)' : ''}`,
  };
}

export function formatRegistrationNumber(reg) {
  if (!reg) return '';
  const clean = String(reg).replace(/\s+/g, '').toUpperCase();
  const match = clean.match(/^([A-Z]{2})(\d{2})([A-Z]{1,3})(\d{1,4})$/);
  if (!match) return clean;
  return `${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
}

export function isSameLocation(a, b) {
  if (!a || !b) return false;
  if (a.latitude != null && b.latitude != null && a.longitude != null && b.longitude != null) {
    if (Math.abs(a.latitude - b.latitude) < 1e-5 && Math.abs(a.longitude - b.longitude) < 1e-5) {
      return true;
    }
  }
  return Boolean(a.displayName && b.displayName && a.displayName.trim().toLowerCase() === b.displayName.trim().toLowerCase());
}

export const istIso = (date, time) => new Date(`${date}T${time}:00+05:30`).toISOString();
