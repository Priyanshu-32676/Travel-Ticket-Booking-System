import { describe, expect, it, vi } from 'vitest';

const { rpcMock, invokeMock } = vi.hoisted(() => ({
  rpcMock: vi.fn().mockResolvedValue({ data: { updated_at: '2026-12-27T00:00:00Z' }, error: null }),
  invokeMock: vi.fn().mockResolvedValue({ data: { ok: true }, error: null }),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: rpcMock,
    functions: { invoke: invokeMock },
  },
}));

import { saveAdminAgencySettings, uploadAgencyAsset } from '../services/adminService';

describe('adminService agency settings', () => {
  it('calls update_agency_settings with exact documented parameters and no path params', async () => {
    const result = await saveAdminAgencySettings({
      agencyName: 'Test Travels',
      phone: '+919876543210',
      email: 'desk@example.com',
      address: 'Main Road',
      upiId: 'test@upi',
      currency: 'INR',
      tatkalCustomerCutOffLabel: '9:30 AM IST',
      tatkalMaxPassengers: 4,
    });

    expect(result.error).toBeNull();
    expect(rpcMock).toHaveBeenCalledWith('update_agency_settings', {
      p_agency_name: 'Test Travels',
      p_phone: '+919876543210',
      p_email: 'desk@example.com',
      p_address: 'Main Road',
      p_upi_id: 'test@upi',
      p_currency: 'INR',
      p_tatkal_customer_cutoff_label: '9:30 AM IST',
      p_tatkal_max_passengers: 4,
    });

    const sentPayload = rpcMock.mock.calls[0][1];
    expect(sentPayload).not.toHaveProperty('p_logo_path');
    expect(sentPayload).not.toHaveProperty('p_payment_qr_path');
  });

  it('calls upload_agency_asset with FormData containing asset_type and file', async () => {
    const fakeFile = new File(['abc'], 'logo.png', { type: 'image/png' });
    await uploadAgencyAsset('logo', fakeFile);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [fnName, options] = invokeMock.mock.calls[0];
    expect(fnName).toBe('upload_agency_asset');
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.body.get('asset_type')).toBe('logo');
    expect(options.body.get('file')).toBe(fakeFile);
  });
});
