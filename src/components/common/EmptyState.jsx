import EmptyArt from '../art/EmptyArt';

// art: a drawn vehicle on an empty road instead of the icon, where the list is about journeys.
export default function EmptyState({ icon: Icon, art, title, description, action }) {
  return (
    <div className="card-surface motion-enter flex flex-col items-center gap-3 px-6 py-8 text-center sm:py-12">
      {art ? <EmptyArt type={art} /> : Icon ? (
        <div className="empty-art" aria-hidden="true">
          <span className="icon-tile"><Icon className="h-6 w-6" /></span>
        </div>
      ) : null}
      <div className="space-y-1">
        <h3 className="text-lg font-bold text-ink">{title}</h3>
        {description ? <p className="mx-auto max-w-sm text-[15px] text-slate-600">{description}</p> : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
