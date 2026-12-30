import { lazy, Suspense, useCallback, useState } from 'react';
import { TrainFront } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useRailRequest } from '../../components/train/useRailRequest';
import LiveTrainStatus from '../../components/train/LiveTrainStatus';

const TrainRouteMap = lazy(() => import('../../components/train/TrainRouteMap'));
const modes = [
  ['live', 'Live & details'], ['between', 'Between stations'],
  ['enquiries', 'PNR, seats & fare'], ['exceptions', 'Operational updates'],
];
const detailModes = [['schedule', 'Timetable'], ['route', 'Map'], ['coaches', 'Coaches'], ['delay', 'Delay analysis']];
const classes = ['1A','2A','3A','3E','CC','EC','EA','FC','SL','2S','VS','CH','SH','VC','EV'];
const quotas = ['GN','TQ','PT','LD','DF','FT','SS','YU','DP','HP','PH'];
const panel = 'card-surface space-y-4 p-5 sm:p-6';

function minutes(value) {
  if (!Number.isFinite(value)) return 'Unavailable';
  return `${Math.floor(value / 60)}h ${value % 60}m`;
}
function Facts({ items }) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {items.map(([label, value]) => <div key={label} className="rounded-md bg-slate-50 p-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{value ?? 'Unavailable'}</dd>
    </div>)}
  </dl>;
}
function RequestState({ loading, error, result }) {
  return <>
    {loading && <p role="status" className="text-sm text-slate-600">Loading train information…</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {result?.stale && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
      Showing older cached information. Confirm operational details before travelling.
    </p>}
  </>;
}
function Field({ label, value, onChange, placeholder, type = 'text', pattern, maxLength, children }) {
  return <label className="block">
    <span className="field-label">{label}</span>
    {children || <input className="field-input" type={type} required value={value} placeholder={placeholder}
      pattern={pattern} maxLength={maxLength} onChange={e => onChange(type === 'date' ? e.target.value : e.target.value.toUpperCase())} />}
  </label>;
}
function StationField(props) {
  return <Field {...props} placeholder="Station code" pattern="[A-Za-z0-9]{2,8}" />;
}
function Tabs({ options, selected, onChange, label }) {
  return <div aria-label={label} className="flex flex-wrap gap-2">
    {options.map(([key, name]) => <button key={key} type="button" aria-pressed={selected === key}
      className={selected === key ? 'btn-primary' : 'btn-secondary'} onClick={() => onChange(key)}>{name}</button>)}
  </div>;
}
function Table({ headings, rows }) {
  if (!rows.length) return <p className="text-sm text-slate-600">No information available.</p>;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead className="bg-slate-50 text-slate-600"><tr>{headings.map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-slate-200">{rows.map((row, i) => <tr key={i}>
      {row.map((cell, j) => <td key={j} className="p-3 text-slate-800">{cell ?? '—'}</td>)}
    </tr>)}</tbody>
  </table></div>;
}
function haltMinutes(stop) {
  if (!stop.arrival || !stop.departure || !Number.isFinite(stop.arrivalDay) || !Number.isFinite(stop.departureDay)) return '—';
  const parse = t => /^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN;
  const duration = (stop.departureDay - stop.arrivalDay) * 1440 + parse(stop.departure) - parse(stop.arrival);
  return Number.isFinite(duration) && duration >= 0 ? `${duration} min` : '—';
}
function LiveTools({ initialNumber }) {
  const [selected, setSelected] = useState(initialNumber);
  const [detail, setDetail] = useState('');
  const [live, setLive] = useState(null);
  const detailRequest = useRailRequest();
  const data = detailRequest.result?.data;
  const handleSearch = useCallback(number => {
    setSelected(number);
    setDetail('');
    setLive(null);
  }, []);
  function loadDetail(key) {
    setDetail(key);
    detailRequest.run(key, { number: selected });
  }
  return <div className="space-y-5">
    <LiveTrainStatus initialNumber={initialNumber} showHeading={false} onSearch={handleSearch} onResult={setLive} />
    {selected && <section className={panel}>
        <Tabs options={detailModes} selected={detail} onChange={loadDetail} label="Train details" />
        <RequestState {...detailRequest} />
        {detail === 'schedule' && data && <>
          <Facts items={[
            ['Source', data.train?.source?.name], ['Destination', data.train?.destination?.name],
            ['Journey duration', minutes(data.train?.duration)], ['Distance', data.train?.distance == null ? null : `${data.train.distance} km`],
            ['Running days', data.train?.runDays?.join(', ')],
          ]} />
          <Table headings={['Station', 'Arrival', 'Departure', 'Halt', 'Distance', 'Platform']}
            rows={(data.route || []).map(s => [`${s.station?.name || ''} (${s.station?.code || ''})`,
              s.arrival || '—', s.departure || '—', haltMinutes(s), s.distance == null ? '—' : `${s.distance} km`, s.platform])} />
        </>}
        {detail === 'route' && data && <Suspense fallback={<p>Loading map…</p>}><TrainRouteMap route={data} live={live} /></Suspense>}
        {detail === 'coaches' && data && <>
          <h3 className="font-semibold">Coach arrangement</h3>
          <div className="flex flex-wrap gap-2">{(data.rake || []).map(c => <div key={c.position}
            className="rounded-md border border-brand-200 bg-brand-50 px-3 py-2 text-center text-xs text-brand-900">
            <strong className="block text-sm">{c.code}</strong>{c.className}<span className="block">#{c.position}</span>
          </div>)}</div>
          {!data.rake?.length && <p>No coach layout available.</p>}
        </>}
        {detail === 'delay' && data && <>
          <Facts items={[
            ['Average arrival delay', data.summary?.averageArrivalDelayMinutes == null ? null : `${data.summary.averageArrivalDelayMinutes} min`],
            ['Punctuality', data.summary?.punctualityPercentage == null ? null : `${data.summary.punctualityPercentage}%`],
            ['Maximum delay station', data.summary?.maxDelayStation?.stationName],
          ]} />
          <Table headings={['Station', 'Arrival delay (min)', 'Departure delay (min)']}
            rows={(data.route || []).map(s => [s.stationName, s.arrivalDelayMinutes, s.departureDelayMinutes])} />
          <p className="text-sm text-slate-600">AI predictions and confidence are unavailable. The arrival estimate uses the timetable and reported delay.</p>
        </>}
    </section>}
  </div>;
}

function BetweenTools({ onOpenTrain }) {
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const request = useRailRequest();
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Trains between stations</h2>
    <form className="grid items-end gap-3 sm:grid-cols-3" onSubmit={e => {
      e.preventDefault(); request.run('between', { source, destination });
    }}>
      <StationField label="Source" value={source} onChange={setSource} />
      <StationField label="Destination" value={destination} onChange={setDestination} />
      <button className="btn-primary" disabled={request.loading}>Search trains</button>
    </form>
    <RequestState {...request} />
    {request.result && <Table headings={['Train', 'Departure', 'Arrival', 'Duration']}
      rows={(request.result.data?.trains || []).map(t => [
        <button key={t.train?.number} type="button" className="font-medium text-brand-800 hover:underline"
          onClick={() => onOpenTrain(t.train?.number)} disabled={!t.train?.number}>
          {t.train?.number} · {t.train?.name}
        </button>,
        t.from?.departure, t.to?.arrival, minutes(t.duration)])} />}
  </section>;
}

function EnquiryTools() {
  const [kind, setKind] = useState('pnr');
  const [form, setForm] = useState({ pnr: '', number: '', source: '', destination: '', journeyDate: '', classCode: '3A', quotaCode: 'GN' });
  const request = useRailRequest();
  const update = key => value => setForm(prev => ({ ...prev, [key]: value }));
  const data = request.result?.data;
  return <section className={panel}>
    <Tabs options={[['pnr','PNR status'],['seats','Seat availability'],['fare','Train fare']]} selected={kind}
      onChange={setKind} label="Enquiry type" />
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => {
      e.preventDefault();
      const { pnr, number, source, destination, journeyDate, classCode, quotaCode } = form;
      request.run(kind, kind === 'pnr' ? { pnr } : { number, source, destination, journeyDate, classCode, quotaCode });
    }}>
      {kind === 'pnr' ? <Field label="10-digit PNR" value={form.pnr} onChange={update('pnr')} pattern="[0-9]{10}" /> : <>
        <Field label="Train number" value={form.number} onChange={update('number')} maxLength={20} />
        <StationField label="Boarding station" value={form.source} onChange={update('source')} />
        <StationField label="Destination" value={form.destination} onChange={update('destination')} />
        <Field label="Journey date" type="date" value={form.journeyDate} onChange={update('journeyDate')} />
        {[['classCode','Class',classes],['quotaCode','Quota',quotas]].map(([key,label,values]) =>
          <Field key={key} label={label}><select className="field-input" value={form[key]} onChange={e => update(key)(e.target.value)}>
            {values.map(v => <option key={v}>{v}</option>)}
          </select></Field>)}
      </>}
      <button className="btn-primary justify-self-start" disabled={request.loading}>Check {kind === 'pnr' ? 'PNR' : kind}</button>
    </form>
    <RequestState {...request} />
    {data && request.result && ((data.pnrNumber && kind === 'pnr') ? <>
      <Facts items={ [['Train', data.train?.name], ['Journey date', data.journey?.date], ['Chart status', data.charting?.status]] } />
      <Table headings={['Passenger', 'Booking status', 'Current status', 'Coach', 'Berth']}
        rows={(data.passengers || []).map(p => [p.passengerNumber, p.bookingStatus, p.currentStatus, p.coach, p.berthNumber])} />
    </> : kind === 'seats' && data.calendar ? <Table headings={['Date','Availability']}
      rows={data.calendar.map(d => [d.date, d.status])} /> : kind === 'fare' && data.breakdown ?
      <Facts items={Object.entries(data.breakdown).map(([k,v]) => [k.replace(/([A-Z])/g, ' $1'), v == null ? null : `₹${v}`])} /> :
      <p className="text-sm text-slate-600">No enquiry data available for this selection.</p>)}
    <p className="text-xs text-slate-600">Enquiry data is provided by RailRadar. Confirm critical details with IRCTC.</p>
  </section>;
}

function ExceptionsTools() {
  const [type, setType] = useState('');
  const request = useRailRequest();
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Train exceptions</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); request.run('exceptions', { type }); }}>
      <label><span className="field-label">Update type</span>
        <select className="field-input" value={type} onChange={e => setType(e.target.value)}>
          <option value="">All updates</option><option value="cancelled">Cancelled</option>
          <option value="diverted">Diverted</option><option value="rescheduled">Rescheduled</option>
          <option value="partially_cancelled">Partially cancelled</option>
          <option value="partial_source">Source changed</option><option value="partial_destination">Destination changed</option>
        </select></label>
      <button className="btn-primary" disabled={request.loading}>Check updates</button>
    </form>
    <RequestState {...request} />
    {request.result && <Table headings={['Train', 'Status', 'Update']}
      rows={(request.result.data?.trains || []).map(t => [`${t.trainNumber} · ${t.trainName}`, t.status, t.message])} />}
  </section>;
}

export default function TrainToolsPage() {
  useDocumentTitle('Train tools');
  const [mode, setMode] = useState('live');
  const [selectedNumber, setSelectedNumber] = useState('');
  return <div className="space-y-6">
    <header className="flex items-start gap-3">
      <TrainFront className="mt-1 h-6 w-6 text-brand-700" aria-hidden="true" />
      <div><h1 className="text-2xl font-bold text-slate-900">Train tools</h1>
        <p className="mt-1 text-sm text-slate-600">Track trains, review routes and check enquiries.</p></div>
    </header>
    <Tabs options={modes} selected={mode} onChange={setMode} label="Train tools" />
    {mode === 'live' && <LiveTools initialNumber={selectedNumber} />}
    {mode === 'between' && <BetweenTools onOpenTrain={number => { setSelectedNumber(number); setMode('live'); }} />}
    {mode === 'enquiries' && <EnquiryTools />}
    {mode === 'exceptions' && <ExceptionsTools />}
  </div>;
}
