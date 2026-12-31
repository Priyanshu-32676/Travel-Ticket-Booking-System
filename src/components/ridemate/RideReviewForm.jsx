import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button, Card } from './ui';

const WORDS = ['', 'Very bad', 'Bad', 'Fine', 'Good', 'Very good'];
export default function RideReviewForm({ booking, busy, onSave }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  if (booking.reviewed) return <Card title="Thank you for your review" text="Reviews appear when both people have rated, or after 7 days." />;
  return (
    <Card title={`How was the ride with ${booking.other?.name}?`} text="Your answer stays hidden until both have rated, or 7 days have passed.">
      <form onSubmit={(e) => { e.preventDefault(); onSave(rating, comment); }} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)} className="grid h-11 w-11 place-items-center"><Star className={`h-8 w-8 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}`} aria-hidden="true" /></button>)}
          </div>
          <span className="text-sm font-semibold text-ink">{WORDS[rating]}</span>
        </div>
        <textarea aria-label="Comment" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything to add? (optional)" className="rm-input" />
        <Button type="submit" busy={busy} disabled={!rating}>Save review</Button>
      </form>
    </Card>
  );
}
