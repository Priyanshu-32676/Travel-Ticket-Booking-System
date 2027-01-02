import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TrainFront } from 'lucide-react';

function clockTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true
  }).format(date);
}

function StopTime({ scheduled, actual, delay }) {
  const timestamp = Date.parse(scheduled);
  const estimate = Number.isFinite(timestamp) && Number.isFinite(delay)
    ? new Date(timestamp + delay * 60000).toISOString() : null;
  return <div className="rail-time">
    <span>{clockTime(scheduled)}</span>
    {(actual || estimate) && <small title={actual ? 'Actual time' : 'Estimated time'}>{clockTime(actual || estimate)}</small>}
  </div>;
}

export default function StationTimeline({ stops, currentSequence, distanceKm, isLive = false }) {
  const [markerTop, setMarkerTop] = useState(null);
  const listRef = useRef(null);
  const boardRef = useRef(null);
  const currentRef = useRef(null);
  const rowsRef = useRef(new Map());
  const currentIndex = stops.findIndex(s => s.sequence === currentSequence);

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = currentRef.current;
    if (!list || !row || currentIndex < 0) {
      setMarkerTop(null);
      return;
    }
    const measure = () => {
      const center = element => element.offsetTop + element.offsetHeight / 2;
      let top = center(row);
      if (isLive && Number.isFinite(distanceKm)) {
        const measured = stops.map(s => ({
          distance: Number.isFinite(s.distance) ? s.distance : s.distanceFromOriginKm,
          element: rowsRef.current.get(s.sequence)
        })).filter(s => Number.isFinite(s.distance) && s.element);
        const before = measured.filter(s => s.distance <= distanceKm).at(-1);
        const after = measured.find(s => s.distance > distanceKm);
        if (before && after && after.distance > before.distance) {
          const fraction = (distanceKm - before.distance) / (after.distance - before.distance);
          top = center(before.element) + fraction * (center(after.element) - center(before.element));
        }
      }
      setMarkerTop(top);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(list);
    return () => observer?.disconnect();
  }, [currentSequence, currentIndex, stops, distanceKm, isLive]);

  function showLocation() {
    const board = boardRef.current;
    const row = currentRef.current;
    if (!board || !row) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    board.scrollTo?.({ top: Math.max(0, row.offsetTop - board.clientHeight * 0.35), behavior: reduced ? 'auto' : 'smooth' });
  }

  useEffect(() => {
    if (currentIndex >= 3) {
      const board = boardRef.current;
      const row = currentRef.current;
      if (board && row) board.scrollTop = Math.max(0, row.offsetTop - board.clientHeight * 0.35);
    }
  }, [currentSequence, currentIndex]);

  if (!stops.length) return <p role="status" className="text-sm text-slate-600">Station updates are unavailable for this journey.</p>;
  return <section aria-label="Train route" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="section-heading">Route</h3>
      {currentIndex >= 0 && <button type="button" className="btn-secondary" onClick={showLocation}>
        Show location
      </button>}
    </div>
    <div className="rail-board">
      <div className="rail-columns" aria-hidden="true"><span>Arrival</span><span /><span>Station</span><span>Departure</span></div>
      <div ref={boardRef} className="rail-scroll" tabIndex={0} aria-label="Scrollable station route">
      <ol ref={listRef} className="rail-stops">
        {markerTop !== null && currentIndex >= 0 && <li className={'rail-train-marker' + (isLive ? ' rail-train-live' : '')}
          style={{ top: markerTop }} aria-hidden="true"><TrainFront size={17} /></li>}
        {stops.map((s, index) => {
          const current = s.sequence === currentSequence;
          const passed = s.status === 'departed' || (currentIndex >= 0 && index < currentIndex);
          const distance = Number.isFinite(s.distance) ? s.distance : s.distanceFromOriginKm;
          return <li key={s.sequence} ref={element => {
              if (element) rowsRef.current.set(s.sequence, element);
              else rowsRef.current.delete(s.sequence);
              if (current) currentRef.current = element;
            }}
            className={'rail-stop' + (current ? ' rail-stop-current' : '') + (passed && !current ? ' rail-stop-passed' : '')}>
            <StopTime scheduled={s.scheduledArrival} actual={s.actualArrival} delay={s.delayArrival} />
            <span className="rail-dot" aria-hidden="true" />
            <div className="rail-station">
              <strong>{s.stationName || 'Station unavailable'}</strong>
              <span>{[s.stationCode, Number.isFinite(distance) ? distance + ' km' : '', s.platform ? 'Platform ' + s.platform : ''].filter(Boolean).join(' · ')}</span>
              {current && <span className="rail-location-label">{isLive ? 'Live reported location' : 'Last reported location'}</span>}
            </div>
            <StopTime scheduled={s.scheduledDeparture} actual={s.actualDeparture} delay={s.delayDeparture} />
          </li>;
        })}
      </ol>
      </div>
    </div>
    <p className="text-xs text-slate-600">Times in IST. Secondary times are actual or estimated when available.</p>
  </section>;
}
