import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FEEDBACK_RATINGS,
  MAX_FEEDBACK_COMMENT_LENGTH,
} from '../../utils/feedback';
import {
  getBookingFeedback,
  submitBookingFeedback,
} from '../../services/feedbackService';

export default function BookingFeedbackCard({ bookingId, isEligible }) {
  const [checking, setChecking] = useState(Boolean(isEligible));
  const [visible, setVisible] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [rating, setRating] = useState(null);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;

    async function checkFeedback() {
      if (!bookingId || !isEligible) {
        if (active) {
          setChecking(false);
          setVisible(false);
        }
        return;
      }

      setChecking(true);
      const { data, error } = await getBookingFeedback(bookingId);
      if (!active) return;

      if (error || data !== null) {
        setVisible(false);
      } else {
        setVisible(true);
      }
      setChecking(false);
    }

    checkFeedback();
    return () => {
      active = false;
    };
  }, [bookingId, isEligible]);

  if (!isEligible || checking || !visible) {
    return null;
  }

  if (submitted) {
    return (
      <section
        aria-live="polite"
        className="card-surface border-emerald-200 bg-emerald-50/70 p-6"
      >
        <h2 className="text-lg font-semibold text-slate-900">
          Thank you for your feedback
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          Your rating has been saved. We appreciate you sharing your experience.
        </p>
      </section>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;

    if (!rating) {
      setErrorMessage('Please select a rating before submitting.');
      return;
    }

    setSaving(true);
    setErrorMessage('');
    const result = await submitBookingFeedback({
      bookingId,
      rating,
      comment,
      skipped: false,
    });
    setSaving(false);

    if (result.alreadySubmitted) {
      setVisible(false);
      return;
    }

    if (result.error) {
      setErrorMessage(result.error);
      toast.error(result.error);
      return;
    }

    setSubmitted(true);
    toast.success('Thank you for your feedback.');
  }

  async function handleSkip() {
    if (saving) return;

    setSaving(true);
    setErrorMessage('');
    const result = await submitBookingFeedback({
      bookingId,
      rating: null,
      comment: null,
      skipped: true,
    });
    setSaving(false);

    if (result.alreadySubmitted) {
      setVisible(false);
      return;
    }

    if (result.error) {
      setErrorMessage(result.error);
      toast.error(result.error);
      return;
    }

    setVisible(false);
  }

  return (
    <section
      aria-labelledby="booking-feedback-heading"
      className="card-surface space-y-4 p-6"
    >
      <div>
        <h2
          id="booking-feedback-heading"
          className="text-lg font-semibold text-slate-900"
        >
          How was your booking experience?
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a rating from 1 to 5 and optionally leave a short comment.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <fieldset disabled={saving} className="space-y-2">
          <legend className="field-label">
            Rating <span aria-hidden="true">*</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_RATINGS.map((item) => {
              const selected = rating === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={saving}
                  aria-label={`${item.value} - ${item.label}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setRating(item.value);
                    setErrorMessage('');
                  }}
                  className={`flex min-w-[60px] flex-col items-center rounded-md border px-3 py-2 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
                    selected
                      ? 'border-brand-700 bg-brand-50 text-brand-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-2xl leading-none" aria-hidden="true">
                    {item.emoji}
                  </span>
                  <span className="mt-1 text-xs font-medium">{item.value}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="feedback-comment" className="field-label mb-0">
              Comment (optional)
            </label>
            <span className="text-xs text-slate-500">
              {comment.length}/{MAX_FEEDBACK_COMMENT_LENGTH}
            </span>
          </div>
          <textarea
            id="feedback-comment"
            rows={3}
            maxLength={MAX_FEEDBACK_COMMENT_LENGTH}
            disabled={saving}
            value={comment}
            onChange={(e) =>
              setComment(e.target.value.slice(0, MAX_FEEDBACK_COMMENT_LENGTH))
            }
            placeholder="Share anything that went well or could be improved"
            className="field-input mt-1"
          />
        </div>

        {errorMessage ? (
          <p role="alert" className="text-sm font-medium text-red-700">
            {errorMessage}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Submitting...' : 'Submit feedback'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSkip}
            className="btn-secondary"
          >
            Skip
          </button>
        </div>
      </form>
    </section>
  );
}
