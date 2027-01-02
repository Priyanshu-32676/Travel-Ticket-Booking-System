import { useState } from 'react';
import { Plus } from 'lucide-react';

// Questions with answers that open in place. items: [{ q, a }]. first: which one is open at the start, -1 for none.
export default function Questions({ items, first = -1 }) {
  const [open, setOpen] = useState(first);
  return (
    <div className="v-questions">
      {items.map((item, i) => (
        <div key={item.q} className={open === i ? 'is-open' : ''}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><span>{item.q}</span><Plus className="h-5 w-5 shrink-0" aria-hidden="true" /></button>
          {open === i ? <p className="step-in">{item.a}</p> : null}
        </div>
      ))}
    </div>
  );
}
