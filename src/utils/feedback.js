export const FEEDBACK_RATINGS = [
  { value: 1, emoji: '😠', label: 'Very unhappy' },
  { value: 2, emoji: '🙁', label: 'Unhappy' },
  { value: 3, emoji: '😐', label: 'Neutral' },
  { value: 4, emoji: '🙂', label: 'Happy' },
  { value: 5, emoji: '😄', label: 'Very happy' },
];

export const MAX_FEEDBACK_COMMENT_LENGTH = 500;

export function getFeedbackRatingMeta(rating) {
  const num = Number(rating);
  return FEEDBACK_RATINGS.find((item) => item.value === num) || null;
}
