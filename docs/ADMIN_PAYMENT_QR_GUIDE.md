# Admin Payment QR Guide (IMPLEMENTED — NOT YET DEPLOYED)

```javascript
// 1. Save UPI details
await supabase.rpc('update_my_payment_details', {
  p_account_holder_name: accountName,
  p_upi_id: upiId,
});

// 2. Upload QR (max 5 MB: JPEG/PNG/WEBP)
const form = new FormData();
form.append('file', qrFile);
await supabase.functions.invoke('upload_admin_payment_qr', { body: form });

// 3. Customer downloads quotation QR (60s signed URL)
const { data } = await supabase.functions.invoke('get_signed_download_url', {
  body: { quotation_id: quotationId },
});
```
