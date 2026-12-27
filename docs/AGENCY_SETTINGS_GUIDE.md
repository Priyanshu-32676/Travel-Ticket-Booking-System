# Agency Settings & Assets Guide (Member 2)

```javascript
// Update agency settings (Admin)
await supabase.rpc('update_agency_settings', {
  p_agency_name: name,
  p_phone: phone,
  p_email: email,
  p_address: address,
  p_upi_id: upiId,
  p_currency: 'INR',
});

// Upload logo or payment_qr (Admin, max 5 MB: JPG/PNG/WEBP)
const form = new FormData();
form.append('asset_type', 'payment_qr'); // or 'logo'
form.append('file', imageFile);
await supabase.functions.invoke('upload_agency_asset', { body: form });

// Get 60s signed URL for agency asset
const { data } = await supabase.functions.invoke('get_signed_download_url', {
  body: { agency_asset: 'payment_qr' },
});
```
