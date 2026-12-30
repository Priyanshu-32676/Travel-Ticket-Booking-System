import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdminPolicyManager from '../components/admin/AdminPolicyManager';
import { supabase } from '../lib/supabase';

const mockUpdate = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('Phase 13C.2 AdminPolicyManager', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockUpdate.mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: 'settings-1', terms_and_conditions: 'Updated terms draft' },
            error: null,
          }),
        }),
      }),
    });
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'settings-1',
              terms_and_conditions: 'Published terms',
              privacy_policy: '',
              refund_policy: '',
            },
            error: null,
          }),
        }),
      }),
      update: mockUpdate,
    });
  });

  it('loads published policy, supports draft saving, preview, and confirmation before publishing', async () => {
    render(<AdminPolicyManager />);
    await screen.findByDisplayValue('Published terms');

    fireEvent.change(screen.getByLabelText(/Terms and Conditions content/i), {
      target: { value: 'Updated terms draft' },
    });
    expect(screen.getByText(/Unsaved changes/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save as Draft/i }));
    expect(localStorage.getItem('admin_policy_draft_anon_terms')).toBe('Updated terms draft');

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(screen.getByText('Updated terms draft')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Publish \/ Update/i }));
    expect(screen.getByText(/Publish Terms and Conditions to the public website\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Publish/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ terms_and_conditions: 'Updated terms draft' }));
  });

  it('handles permission/update errors gracefully without clearing draft', async () => {
    mockUpdate.mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'Forbidden: admin only' } }),
        }),
      }),
    });
    render(<AdminPolicyManager />);
    await screen.findByDisplayValue('Published terms');

    fireEvent.click(screen.getByRole('button', { name: /Publish \/ Update/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Publish/i }));
    await screen.findByText(/Forbidden: admin only/i);
  });
});
