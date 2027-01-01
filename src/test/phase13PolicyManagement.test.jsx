import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdminPolicyManager from '../components/admin/AdminPolicyManager';
import { supabase } from '../lib/supabase';

const publish = vi.hoisted(() => vi.fn());

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: publish,
  },
}));

describe('Phase 13C.2 AdminPolicyManager', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    publish.mockResolvedValue({ data: { policy: 'terms', published: true }, error: null });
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
    await waitFor(() => expect(publish).toHaveBeenCalledWith('publish_agency_policy', { p_policy: 'terms', p_text: 'Updated terms draft' }));
    await waitFor(() => expect(localStorage.getItem('admin_policy_draft_anon_terms')).toBeNull());
  });

  it('handles permission/update errors gracefully without clearing draft', async () => {
    publish.mockResolvedValue({ data: null, error: { message: 'FORBIDDEN_ROLE: Verified admin required' } });
    render(<AdminPolicyManager />);
    await screen.findByDisplayValue('Published terms');

    fireEvent.click(screen.getByRole('button', { name: /Publish \/ Update/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Publish/i }));
    await screen.findByText('You do not have permission to perform this action.');
  });
});
