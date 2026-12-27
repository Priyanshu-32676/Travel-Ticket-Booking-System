# Phase 6B Integration Guide (Pending Deployment)

## 1. Per-Passenger Berth Preference
Pass `berth_preference` inside each passenger object in `create_booking`:
```javascript
p_passengers: [{ full_name: 'A', age: 25, gender: 'male', passenger_type: 'adult', berth_preference: 'Lower' }]
```

## 2. Primary Admin Contact & Public Agency Info (`anon` + `authenticated`)
```javascript
const { data: contact } = await supabase.rpc('get_primary_admin_contact');
const { data: agency } = await supabase.rpc('get_public_agency_info');
```

## 3. Per-Admin Payment Details & QR
```javascript
await supabase.rpc('update_my_payment_details', { p_account_holder_name: name, p_upi_id: upiId });
const form = new FormData();
form.append('file', qrFile);
await supabase.functions.invoke('upload_admin_payment_qr', { body: form });
```

## 4. Admin Revenue Report
```javascript
const { data } = await supabase.rpc('get_admin_revenue_report', {
  p_start_date: '2027-01-01',
  p_end_date: '2027-01-31',
});
```
