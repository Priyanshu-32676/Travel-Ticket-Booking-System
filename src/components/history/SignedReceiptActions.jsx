import { SITE_URL } from '../../utils/seo';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { signedReceiptAction } from '../../services/signedReceiptService';
import { getReceiptUrl } from '../../services/digitalReceiptService';

export default function SignedReceiptActions({ receipt, refundId, admin = false }) {
  const [metadata,setMetadata] = useState(null), [error,setError] = useState('');
  const [revision,setRevision] = useState(0), [action,setAction] = useState(''), [reason,setReason] = useState('');
  const [history,setHistory] = useState(false), [busy,setBusy] = useState(false), [notice,setNotice] = useState('');
  useEffect(() => {
    let active = true;
    setMetadata(null); setError('');
    signedReceiptAction(refundId ? 'refund_metadata' : 'metadata',refundId || receipt.id).then(r => { if (active) setMetadata(r); })
      .catch(() => { if (active) setError('Signature information is unavailable.'); });
    return () => { active = false; };
  },[receipt?.id,refundId,revision]);
  const docs = metadata?.documents || [], newest = docs[0], issued = docs.find(d => d.state === 'issued');
  const legacy = !refundId && (receipt?.generation_state === 'ready' || (!receipt?.generation_state && Boolean(receipt?.file_path)));
  const legacyDownload = legacy && (!newest || (newest.legacy_reissue && ['pending','processing'].includes(newest.state)));
  useEffect(() => {
    if (!newest || !['pending','processing'].includes(newest.state)) return;
    const timer = setInterval(() => setRevision(v => v+1),15000);
    return () => clearInterval(timer);
  },[newest?.id,newest?.state]);
  const verificationDoc = issued || (newest && ['revoked','superseded'].includes(newest.state) ? newest : null);
  const verification = verificationDoc && '/verify-receipt?token=' + encodeURIComponent(verificationDoc.verification_token);
  async function download(view = false) {
    setError('');
    try {
      const url = issued ? (await signedReceiptAction('download',issued.id,{download:!view})).url
        : (await getReceiptUrl(receipt.id,!view)).url;
      if (!url) throw new Error('Receipt unavailable.');
      const link = document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.click();
    } catch (e) { setError(e.message); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(SITE_URL + verification); setNotice('Verification link copied.'); }
    catch { setError('Could not copy the link. Open Verify receipt to share it.'); }
  }
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await signedReceiptAction(action,action === 'legacy_reissue' ? receipt.id : newest.id,{reason});
      setNotice('Request recorded. Receipt processing may take a few minutes.');
      setAction(''); setReason(''); setRevision(v => v+1);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const controls = admin && metadata && [
    ...(newest?.state === 'pending' ? ['retry'] : []),
    ...(newest?.state === 'issued' ? ['revoke','reissue'] : []),
    ...(newest?.state === 'revoked' ? ['reissue'] : []),
    ...(!newest && legacy ? ['legacy_reissue'] : [])
  ];
  return <div className="space-y-2">
    <p className="text-xs text-slate-600">{!metadata ? (error ? 'Signature status unavailable' : 'Checking signature status…') : newest ?
      'Receipt ' + newest.state + (issued ? ' · Digital signature recorded' : '') :
      legacy ? 'Legacy unsigned receipt' : 'Being prepared'}</p>
    <div className="flex flex-wrap gap-2">
      {metadata && (issued || legacyDownload) && <>
        <button className="btn-secondary" onClick={() => download(true)}>View</button>
        <button className="btn-secondary" onClick={() => download()}>Download</button>
      </>}
      {verification && <><Link className="btn-secondary" to={verification}>Verify receipt</Link>
        <button className="btn-secondary" onClick={copy}>Copy link</button></>}
      {controls && controls.map(a => <button key={a} className="btn-secondary" onClick={() => setAction(a)}>
        {{retry:'Retry issuance',revoke:'Revoke',reissue:'Reissue',legacy_reissue:'Sign legacy receipt'}[a]}</button>)}
      {admin && docs.length > 0 && <button className="btn-secondary" onClick={() => setHistory(v => !v)}>Issuance history</button>}
    </div>
    {action && <form className="space-y-2" onSubmit={submit}><label className="field-label">Reason for {action.replace('_',' ')}</label>
      <input className="field-input" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
      <button className="btn-primary" disabled={busy}>Confirm</button> <button type="button" className="btn-secondary" onClick={() => setAction('')}>Cancel</button></form>}
    {history && <ul className="space-y-1 text-xs text-slate-600">{docs.map(d => <li key={d.id}>{d.receipt_number} · {d.state} · {new Date(d.created_at).toLocaleString()}</li>)}
      {(metadata?.events || []).map((ev,i) => <li key={i}>{ev.action} · {ev.reason || 'System'} · {new Date(ev.created_at).toLocaleString()}</li>)}</ul>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
  </div>;
}
