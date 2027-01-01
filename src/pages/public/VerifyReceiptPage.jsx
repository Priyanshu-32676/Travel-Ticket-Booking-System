import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, FileCheck2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import logo from '../../assets/logo.png';
import { COMPANY, FORMERLY } from '../../config/brand';

export const normalizeCode = value => {
  const text = String(value || '').trim();
  try { if (text.startsWith('https://') || text.startsWith('http://')) return new URL(text).searchParams.get('token') || ''; } catch { return ''; }
  return text;
};
export async function localPdfHash(file) {
  if (!file || file.size > 15 * 1024 * 1024 || file.size < 5) throw new Error('Choose a PDF smaller than 15 MB.');
  const bytes = await file.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0,5)) !== '%PDF-') throw new Error('The selected file is not a PDF.');
  const digest = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}
const labels = {
  issued:'Authentic registered receipt', revoked:'Receipt revoked', superseded:'Receipt superseded',
  invalid_signature:'Invalid digital signature', not_found:'Receipt not found', legacy_unsigned:'Legacy unsigned receipt'
};
export default function VerifyReceiptPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [code,setCode] = useState(token), [file,setFile] = useState(null);
  const [result,setResult] = useState(null), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  async function verify(value, selected) {
    setError(''); setResult(null);
    const normalized = normalizeCode(value);
    if (!/^(?:[a-f0-9]{64}|YST-RCP-[0-9]{4}(?:[0-9]{4})?-[0-9]{6,})$/.test(normalized)) {
      setError('Enter the verification code printed on the receipt.'); return;
    }
    if (!supabase) { setError('Verification is temporarily unavailable.'); return; }
    setBusy(true);
    try {
      const hash = selected ? await localPdfHash(selected) : null;
      const {data,error:requestError} = await supabase.functions.invoke('verify_receipt',{body:{token:normalized,pdf_hash:hash}});
      if (requestError || data?.error || !data?.state) throw new Error('Verification is temporarily unavailable. Please try again.');
      setResult(data);
    } catch (e) { setError(e.message || 'Verification is temporarily unavailable.'); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    setCode(token); setFile(null);
    if (token) verify(token,null);
    else { setResult(null); setError(''); }
    // The URL controls automatic QR verification.
  }, [token]);
  return <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
    <header className="flex items-center gap-4"><img src={logo} alt={COMPANY} className="logo h-14 w-14 object-contain" />
      <div><h1 className="page-heading">Verify a receipt</h1><p className="text-sm text-slate-600">Check a {COMPANY} receipt or refund acknowledgement. Receipts issued before 2027 carry our former name, {FORMERLY}.</p></div></header>
    <form className="card-surface space-y-4 p-5 sm:p-7" onSubmit={e => { e.preventDefault(); verify(code,file); }}>
      <label className="block"><span className="field-label">Verification code</span>
        <input className="field-input" value={code} onChange={e => setCode(e.target.value)} placeholder="Enter code from the receipt" required /></label>
      <label className="block"><span className="field-label">Original PDF (optional)</span>
        <input type="file" accept="application/pdf,.pdf" className="field-input" onChange={e => setFile(e.target.files?.[0] || null)} />
        <span className="mt-1 block text-sm text-slate-600">The PDF is checked on this device and is never uploaded.</span></label>
      <button className="btn-primary" disabled={busy}>{busy ? 'Verifying…' : 'Verify receipt'}</button>
    </form>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {result && <section aria-live="polite" className="card-surface space-y-3 p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="h-5 w-5" />{labels[result.state] || 'Verification unavailable'}</h2>
      {result.receipt_number && <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {[['Receipt number',result.receipt_number],['Issuer',result.issuer],['Document',result.document_type === 'refund' ? 'Refund acknowledgement' : 'Payment receipt'],
          ['Amount',result.currency + ' ' + (Number(result.amount_paise)/100).toLocaleString('en-IN',{minimumFractionDigits:2})],
          ['Issued',new Date(result.issued_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}) + ' IST'],
          ['Signature',result.signature_valid ? 'Valid' : 'Invalid']].map(([k,v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>}
      {result.integrity === 'matched' ? <p className="flex items-center gap-2 text-emerald-700"><FileCheck2 className="h-5 w-5" />Original PDF integrity verified.</p>
        : result.integrity === 'mismatch' ? <p className="text-red-700">PDF modified or mismatched.</p>
        : result.signature_valid && <p className="text-sm text-slate-600">The registered record was verified. To check the actual PDF, select the original PDF and verify again.</p>}
    </section>}
  </main>;
}
