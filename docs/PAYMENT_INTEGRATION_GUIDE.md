# Payment & Receipt Integration Guide (Member 2)

## 1. Customer Payment Submission (`submit_payment` Edge Function)
- **Method**: `POST` (`multipart/form-data`)
- **Fields**: `booking_id`, `quotation_id`, `amount`, `currency`, `utr_number`, `file` (max 10 MB; JPG, PNG, WEBP, PDF).
```javascript
const formData = new FormData();
formData.append('booking_id', bookingId);
formData.append('quotation_id', quotationId);
formData.append('amount', totalAmount);
formData.append('currency', 'INR');
formData.append('utr_number', utrNumber);
formData.append('file', receiptFile);

const { data, error } = await supabase.functions.invoke('submit_payment', { body: formData });
```

## 2. Admin Verification RPCs
```javascript
await supabase.rpc('start_payment_verification', { p_payment_id: paymentId });
await supabase.rpc('verify_payment', { p_payment_id: paymentId, p_bank_verified: true });
await supabase.rpc('reject_payment', { p_payment_id: paymentId, p_rejection_reason: reason });
```

## 3. Signed Receipt Download (`get_signed_download_url` Edge Function)
```javascript
const { data, error } = await supabase.functions.invoke('get_signed_download_url', {
  body: { receipt_id: receiptId },
});
// Returns { signedUrl, expiresIn: 60 }
```
