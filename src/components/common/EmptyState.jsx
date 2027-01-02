import Landscape from '../look/Landscape';

// art: the vehicle the list is about waits on its road; without it an icon says what is missing.
export default function EmptyState({ icon: Icon, art, title, description, action }) {
  return (
    <div className="v-empty card-surface motion-enter">
      {art ? <Landscape type={art} /> : Icon ? <div className="v-empty-icon" aria-hidden="true"><Icon className="h-8 w-8" /></div> : null}
      <div className="v-empty-words">
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  );
}
