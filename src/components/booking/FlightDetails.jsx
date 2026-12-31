// A titled list of facts about a flight, used by the booking pages of customers and staff and by the quotation.
export default function FlightDetails({ title, rows, note, className = 'border-t border-slate-200 pt-4' }) {
  if (!rows.length) return null;
  return (
    <div className={className}>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 text-sm lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label}><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-1 break-words font-medium text-slate-900">{value}</dd></div>
        ))}
      </dl>
      {note ? <p className="mt-4 whitespace-pre-line rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"><strong className="font-semibold text-slate-900">Cancellation and changes:</strong> {note}</p> : null}
    </div>
  );
}
