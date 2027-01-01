import { useEffect, useState } from 'react';
import { Camera, Check, Clock, FileText, FolderOpen, Lock, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Badge, Button, CheckRow, Field, Notice, Sheet } from './ui';
import { ID_TYPES, LICENCE_CLASSES, getRideDocSignedUrl, prepareRideDocument, uploadRideDocument } from '../../services/rideDocumentService';
import { startRidePhotoCode } from '../../services/rideVehicleService';
import { istDate } from '../../utils/rideFormat';
import { CHECK_STATUS, ITEMS, checkText, needsMember } from '../../utils/rideOnboarding';

const HELP = {
  identity: 'Your name, photo and date of birth must be readable, and all four corners visible.', profile_photo: 'Only you, looking at the camera, in good light. No sunglasses or cap.', college_id: 'Your name, photo, college and roll number must be readable.',
  driving_licence: 'The number, name, vehicle classes and end date must be readable.', rc: 'The number plate, model, owner and seats must be readable. If the vehicle is not yours, also send the owner\'s written permission when we ask.',
  insurance: 'The page with the vehicle number and the end date.', pollution: 'The page with the vehicle number and the end date.',
  photo_front: 'Stand 2 to 3 metres in front. The number plate must be readable.', photo_rear: 'Stand 2 to 3 metres behind. The number plate must be readable.', photo_side: 'Show the vehicle from one end to the other.',
};
const DATE = { identity: 'Valid until', college_id: 'Valid until (if it is on the card)', driving_licence: 'Licence valid until', rc: 'Registration valid until', insurance: 'Insurance valid until', pollution: 'Certificate valid until' };
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const touch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const size = (n) => (n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function Pick({ label, photo, file, onPick, onRemove, facing = 'environment' }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file || !file.type.startsWith('image/') || !URL.createObjectURL) { setUrl(''); return undefined; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (file) {
    return (
      <div className="rounded-2xl bg-slate-50 p-3">
        {url ? <img src={url} alt="What you are sending" className="max-h-64 w-full rounded-xl object-contain" /> : null}
        <div className="flex items-center gap-3 text-sm"><FileText className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate"><span className="font-semibold text-ink">{file.name}</span> <span className="text-slate-600">{size(file.size)}</span></span><button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-200"><X className="h-5 w-5" /></button></div>
      </div>
    );
  }
  const box = 'flex min-h-[96px] flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-sm font-semibold text-ink focus-within:border-ink hover:border-ink';
  const input = (props) => <input type="file" className="sr-only" onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = ''; }} {...props} />;
  return (
    <div>
      <div className="flex gap-3">
        {touch() ? <label className={box}><Camera className="h-6 w-6" aria-hidden="true" />Take photo{input({ 'aria-label': `Take photo: ${label}`, accept: 'image/*', capture: facing })}</label> : null}
        <label className={box}><FolderOpen className="h-6 w-6" aria-hidden="true" />Choose file{input({ 'aria-label': label, accept: photo ? PHOTO_TYPES : `.pdf,${PHOTO_TYPES}` })}</label>
      </div>
      <p className="mt-1.5 text-sm text-slate-600">{photo ? 'JPG, PNG or WEBP' : 'JPG, PNG, WEBP or PDF (up to 5 MB)'}</p>
    </div>
  );
}

const MARK = { green: ['bg-emerald-700 text-white', Check], amber: ['bg-amber-100 text-amber-900', Clock], blue: ['bg-amber-100 text-amber-900', Clock], red: ['bg-rose-700 text-white', X] };
// The state of a paper at a glance: done, with us, refused, or still to send.
export function StateMark({ tone, icon: Icon }) {
  const [look, Sign] = MARK[tone] ?? ['bg-slate-100 text-ink', Icon];
  return <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${look}`}><Sign className="h-[18px] w-[18px]" /></span>;
}

// One item of the verification: its state, the reason if it was refused, and everything needed to send it.
export default function RideDocUpload({ check, vehicleId = null, request = null, initialOpen = false, onUploaded }) {
  const item = ITEMS[check.item];
  const id = vehicleId ? undefined : item.category;
  const [open, setOpen] = useState(initialOpen);
  const [files, setFiles] = useState({ front: null, back: null });
  const [form, setForm] = useState({ doc_type: '', masked: false, doc_number: '', classes: [], expires_at: '' });
  const [code, setCode] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(false);
  const [stored, setStored] = useState(null); // the front that already arrived, when only the back failed
  const [sent, setSent] = useState(null); // percent while sending
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const busy = sent !== null;
  const licence = check.item === 'driving_licence';
  const vehiclePhoto = item.category === 'vehicle_photo';
  const mustDate = ['driving_licence', 'rc', 'insurance', 'pollution'].includes(check.item) || (check.item === 'identity' && ['passport', 'driving_licence'].includes(form.doc_type));
  const askDate = mustDate || check.item === 'college_id';

  useEffect(() => { if (open && vehiclePhoto && !code) startRidePhotoCode(vehicleId).then(({ data }) => setCode(data?.code ?? '')); }, [open, vehiclePhoto, code, vehicleId]);

  const choose = (part) => async (picked) => {
    if (!picked) return;
    setError('');
    const { file, error: wrong } = await prepareRideDocument(picked, item.category);
    setError(wrong || '');
    setFiles((f) => ({ ...f, [part]: wrong ? null : file }));
  };
  function problem() {
    if (!files.front) return 'Take a photo or choose a file first.';
    if (check.item === 'identity' && !form.doc_type) return 'Choose which ID you are sending.';
    if (form.doc_type === 'aadhaar_masked' && !form.masked) return 'Send a masked Aadhaar and tick the box.';
    if (licence && form.doc_number.replace(/[^A-Za-z0-9]/g, '').length < 9) return 'Enter the licence number as it is on the card.';
    if (licence && !form.classes.length) return 'Choose the vehicle classes on your licence.';
    if (mustDate && !form.expires_at) return 'Please enter the end date on the document.';
    if (askDate && form.expires_at && form.expires_at < istDate()) return 'This document has already ended. Send the current one.';
    return '';
  }
  async function send() {
    const wrong = problem();
    setError(wrong);
    if (wrong) return;
    setSent(0);
    const base = { doc_category: item.category, vehicle_id: vehicleId, side: item.side };
    const details = { ...base, doc_type: check.item === 'identity' ? form.doc_type : null, masked: form.masked || null, expires_at: askDate ? form.expires_at : null, doc_number: licence ? form.doc_number : null, licence_classes: licence ? form.classes.join(',') : null };
    let failed = '';
    if (stored !== files.front) ({ error: failed } = await uploadRideDocument(details, files.front, setSent));
    if (!failed) setStored(files.front);
    if (!failed && files.back) ({ error: failed } = await uploadRideDocument({ ...base, side: 'back' }, files.back, setSent));
    setSent(null);
    setRetry(Boolean(failed));
    if (failed) { setError(failed); return; } // the file stays, so one tap tries again
    toast.success('Sent. Our team will check it.');
    setFiles({ front: null, back: null }); setForm({ doc_type: '', masked: false, doc_number: '', classes: [], expires_at: '' }); setOpen(false);
    onUploaded?.();
  }
  async function view() {
    const tab = window.open('', '_blank');
    const { data, error: failed } = await getRideDocSignedUrl(check.document_id);
    if (failed || !data?.signed_url) { tab?.close(); toast.error(failed || 'The document could not be opened.'); return; }
    if (tab) { tab.opener = null; tab.location = data.signed_url; } else window.location.assign(data.signed_url);
  }

  const urgent = check.required !== false && needsMember(check.status);
  const status = CHECK_STATUS[check.status];
  const again = check.status !== 'not_submitted';
  const text = check.required === false && check.status === 'not_submitted' ? 'Not required for this vehicle.' : checkText(check);
  if (import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === 'true') return <p className="py-3 text-sm text-slate-600">{item.label}: uploads are paused until reviewers are available.</p>;
  return (
    <div id={id} className="flex scroll-mt-24 items-center gap-3 py-3">
      <StateMark tone={status.tone} icon={item.photo ? Camera : FileText} />
      <div className="min-w-0 flex-1 text-sm"><p className="font-semibold text-ink">{item.label}</p><p className={status.tone === 'red' ? 'text-rose-700' : 'text-slate-600'}>{text}</p></div>
      <div className="flex shrink-0 items-center gap-2"><Badge tone={status.tone} className="max-sm:sr-only">{status.label}</Badge>
        {check.status === 'suspended' ? null : <Button small variant={urgent ? 'primary' : 'secondary'} onClick={() => setOpen(true)} aria-label={`${again ? (urgent ? 'Send again' : 'Replace') : 'Add'}: ${item.label}`}>{again ? (urgent ? 'Send again' : 'Replace') : 'Add'}</Button>}</div>
      <Sheet open={open} title={item.label} onClose={() => { if (!busy) setOpen(false); }} footer={<Button className="flex-1" busy={busy} onClick={send}>{busy ? (sent < 100 ? `Sending ${sent}%` : 'Checking the file…') : retry ? 'Try again' : 'Send for checking'}</Button>}>
        <div className="space-y-4">
          {request ? <Notice tone="amber" title="Our team asked for this">{request.instructions}</Notice> : null}
          <p className="text-sm text-slate-700">{HELP[check.item] ?? item.need}</p>
          {vehiclePhoto && code ? <div className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900"><p>Write this code on paper and place it beside the number plate, so we know the photo is from today:</p><p className="mt-1 font-display text-3xl font-bold tracking-widest" aria-label="Photo code">{code}</p><p>It works for 30 minutes.{request?.needs_code ? '' : ' A photo without it takes longer to check.'}</p></div> : null}
          {check.item === 'identity' ? (
            <>
              <Field label="Which ID?"><select value={form.doc_type} onChange={(e) => set({ doc_type: e.target.value })} className="rm-input"><option value="">Choose</option>{Object.entries(ID_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              {form.doc_type === 'aadhaar_masked' ? <CheckRow checked={form.masked} onChange={(v) => set({ masked: v })} label="Only the last 4 digits are visible" text="Download the masked Aadhaar from UIDAI, or cover the first 8 digits. We never store an Aadhaar number." /> : null}
            </>
          ) : null}
          <Pick label={licence ? 'Front of the licence' : item.label} photo={item.photo} facing={check.item === 'profile_photo' ? 'user' : undefined} file={files.front} onPick={choose('front')} onRemove={() => setFiles((f) => ({ ...f, front: null }))} />
          {licence ? (
            <>
              <div><p className="mb-1.5 text-sm font-semibold text-ink">Back of the licence (if it has one)</p><Pick label="Back of the licence" file={files.back} onPick={choose('back')} onRemove={() => setFiles((f) => ({ ...f, back: null }))} /></div>
              <Field label="Licence number"><input value={form.doc_number} maxLength={24} autoCapitalize="characters" autoComplete="off" onChange={(e) => set({ doc_number: e.target.value })} placeholder="AP3920110012345" className="rm-input uppercase" /></Field>
              <fieldset><legend className="mb-2 text-sm font-semibold text-ink">Vehicle classes on the licence</legend><div className="space-y-2">{Object.entries(LICENCE_CLASSES).map(([k, l]) => <CheckRow key={k} label={l} checked={form.classes.includes(k)} onChange={(on) => set({ classes: on ? [...form.classes, k] : form.classes.filter((x) => x !== k) })} />)}</div></fieldset>
            </>
          ) : null}
          {askDate ? <Field label={DATE[check.item]} hint="As printed on the document"><input type="date" value={form.expires_at} min={istDate()} onChange={(e) => set({ expires_at: e.target.value })} className="rm-input" /></Field> : null}
          {busy ? <div role="progressbar" aria-label="Sending" aria-valuemin={0} aria-valuemax={100} aria-valuenow={sent} className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-700 transition-[width]" style={{ width: `${sent}%` }} /></div> : null}
          {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
          <p className="flex gap-2 text-sm text-slate-600"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Stored privately. Only our reviewers can open it, and every opening is recorded. Other members never see it.</p>
          {check.document_id ? <Button variant="quiet" small onClick={view}>View the copy we have</Button> : null}
        </div>
      </Sheet>
    </div>
  );
}
