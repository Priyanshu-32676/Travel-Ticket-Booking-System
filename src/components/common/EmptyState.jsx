export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="card-surface flex flex-col items-start gap-3 p-6 sm:p-8">
      {Icon ? (
        <div className="rounded-xl bg-ink p-3 text-glow">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      ) : null}
      <div className="space-y-1">
        <h3 className="text-xl font-semibold text-ink">{title}</h3>
        {description ? <p className="text-slate-600">{description}</p> : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
