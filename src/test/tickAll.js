import { expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';

// Ticks every point of a consent list. Nothing may be ticked in advance, and the button must stay closed until the last one.
export function tickAll(button) {
  const boxes = screen.getAllByRole('checkbox');
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box).not.toBeChecked();
    if (button) expect(button()).toBeDisabled();
    fireEvent.click(box);
  }
}
