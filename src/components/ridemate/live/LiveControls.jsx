import { CarFront, Compass, LocateFixed, Minus, Navigation2, Plus, Route } from 'lucide-react';

function Control({ icon: Icon, label, active, style, ...rest }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} className={`live-control ${active ? '!bg-ink !text-white' : ''}`} {...rest}><Icon className="h-5 w-5" style={style} aria-hidden="true" /></button>;
}

// The buttons beside the map of a running ride, the same for every map we can show. onTurn and onTraffic are left out where a map cannot do it.
export default function LiveControls({ room, seen, mode, heading, angle = 0, traffic, note, onFollow, onTurn, onAll, onMe, onTraffic, onZoom }) {
  return (
    <>
      <div className="live-controls" style={{ bottom: room.bottom + 16, right: 12 }}>
        {seen && mode !== 'follow' ? <button type="button" onClick={onFollow} className="live-recenter enter"><Navigation2 className="h-4 w-4" aria-hidden="true" />Recentre</button> : null}
        <div className="flex flex-col gap-2">
          {onTurn ? <Control icon={Compass} label={heading ? 'Keep north at the top' : 'Turn the map with the vehicle'} active={heading} style={{ transform: `rotate(${-angle - 45}deg)` }} onClick={onTurn} /> : null}
          <Control icon={Route} label="Show the whole route" active={mode === 'overview'} onClick={onAll} />
          {onTraffic ? <Control icon={CarFront} label="Show traffic" active={traffic} onClick={onTraffic} /> : null}
          {onMe ? <Control icon={LocateFixed} label="Where am I?" onClick={onMe} /> : null}
          <span className="hidden flex-col gap-2 md:flex"><Control icon={Plus} label="Zoom in" onClick={() => onZoom(1)} /><Control icon={Minus} label="Zoom out" onClick={() => onZoom(-1)} /></span>
        </div>
      </div>
      {note ? <p role="status" className="live-note" style={{ bottom: room.bottom + 16 }}>{note}</p> : null}
    </>
  );
}
