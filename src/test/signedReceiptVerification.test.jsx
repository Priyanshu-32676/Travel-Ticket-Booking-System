import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import VerifyReceiptPage, { normalizeCode, localPdfHash } from '../pages/public/VerifyReceiptPage';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({supabase:{functions:{invoke}}}));
const token = 'a'.repeat(64);
beforeEach(() => { invoke.mockReset(); });
describe('public receipt verification', () => {
  it('accepts a verification URL and explains record-only checks', async () => {
    invoke.mockResolvedValue({data:{state:'issued',signature_valid:true,receipt_number:'YST-RCP-20270105-000001',
      issuer:'Yaarido',document_type:'payment',amount_paise:11000,currency:'INR',issued_at:'2027-01-05T10:00:00Z',
      integrity:'not_checked'}});
    expect(normalizeCode('https://example.invalid/verify-receipt?token='+token)).toBe(token);
    render(<MemoryRouter initialEntries={['/verify-receipt?token='+token]}><VerifyReceiptPage /></MemoryRouter>);
    await screen.findByText('Authentic registered receipt');
    expect(screen.getByText(/registered record was verified/)).toBeTruthy();
    expect(screen.queryByText('Original PDF integrity verified.')).toBeNull();
    expect(invoke).toHaveBeenCalledWith('verify_receipt',{body:{token,pdf_hash:null}});
  });
  it('rejects invalid input before calling the service', async () => {
    render(<MemoryRouter><VerifyReceiptPage /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText('Enter code from the receipt'),{target:{value:'bad'}});
    fireEvent.click(screen.getByText('Verify receipt'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(invoke).not.toHaveBeenCalled();
  });
  it.each(['YST-RCP-2027-000008','YST-RCP-20270105-000009'])('accepts the receipt number %s', async number => {
    invoke.mockResolvedValue({data:{state:'not_found'}});
    render(<MemoryRouter><VerifyReceiptPage /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText('Enter code from the receipt'),{target:{value:number}});
    fireEvent.click(screen.getByText('Verify receipt'));
    await screen.findByText('Receipt not found');
    expect(invoke).toHaveBeenCalledWith('verify_receipt',{body:{token:number,pdf_hash:null}});
  });
  it('rejects non-PDF files locally', async () => {
    await expect(localPdfHash({size:10,arrayBuffer:async () => new TextEncoder().encode('not a pdf').buffer})).rejects.toThrow('not a PDF');
  });
});
