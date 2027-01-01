import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const SIDE = '(min-width: 768px), (orientation: landscape) and (max-height: 520px)'; // then the sheet is a panel on the left
export function useSide() {
  const [side, setSide] = useState(() => window.matchMedia?.(SIDE).matches ?? false);
  useEffect(() => { const q = window.matchMedia?.(SIDE); if (!q?.addEventListener) return undefined; const f = () => setSide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return side;
}

// A sheet over the map. Pull it with a finger, or use the handle as a button. peek is always in view, the rest follows when it is open.
// onRoom tells the map how many pixels are covered.
export default function DragSheet({ peek, children, label, onRoom }) {
  const side = useSide();
  const ended = useRef(-1000); // the end of a pull is no tap
  const sheet = useRef(null), top = useRef(null), drag = useRef(null), body = useRef(null);
  const [open, setOpen] = useState(false);
  const [low, setLow] = useState(180); // height of the part that is always in view
  const [pull, setPull] = useState(null); // pixels while a finger moves it
  const full = useCallback(() => (sheet.current ? sheet.current.offsetHeight : 600), []);
  useLayoutEffect(() => {
    if (!top.current || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setLow(top.current.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure); watch.observe(top.current);
    return () => watch.disconnect();
  }, [side]);
  useEffect(() => { onRoom(side ? { top: 0, right: 0, bottom: 0, left: sheet.current?.offsetWidth ?? 380 } : { top: 64, right: 0, left: 0, bottom: low }); }, [side, low, onRoom]);

  function down(e) {
    if (side || e.button > 0 || e.target.closest('a, input, button:not([data-handle])')) return;
    drag.current = { y: e.clientY, time: e.timeStamp, last: e.clientY, speed: 0, moved: false, id: e.pointerId };
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    const by = e.clientY - d.y;
    if (!d.moved) { if (Math.abs(by) < 6) return; d.moved = true; e.currentTarget.setPointerCapture?.(d.id); }
    d.speed = (e.clientY - d.last) / Math.max(1, e.timeStamp - d.time); d.last = e.clientY; d.time = e.timeStamp;
    const range = full() - low, start = open ? 0 : range;
    setPull(Math.min(range + 12, Math.max(-12, start + by)));
  }
  function up(e) {
    const d = drag.current; drag.current = null;
    if (!d?.moved) return;
    const range = full() - low;
    setOpen(Math.abs(d.speed) > 0.45 ? d.speed < 0 : pull < range / 2);
    setPull(null);
    ended.current = e.timeStamp;
  }
  useEffect(() => { if (!open && body.current) body.current.scrollTop = 0; }, [open]);
  const shift = side ? undefined : pull != null ? `translateY(${pull}px)` : open ? 'none' : `translateY(calc(100% - ${low}px))`;
  return (
    <section ref={sheet} aria-label={label} className="live-sheet" style={{ transform: shift, transition: pull != null ? 'none' : undefined }}>
      <div ref={top} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="live-sheet-top">
        {side ? null : <button type="button" data-handle aria-expanded={open} aria-label={open ? 'Show less' : 'Show more'} onClick={(e) => { if (e.timeStamp - ended.current > 80) setOpen((o) => !o); }} className="live-handle"><span /></button>}
        {peek}
      </div>
      <div ref={body} className="live-sheet-body" inert={!side && !open && pull == null ? '' : undefined}>{children}</div>
    </section>
  );
}
