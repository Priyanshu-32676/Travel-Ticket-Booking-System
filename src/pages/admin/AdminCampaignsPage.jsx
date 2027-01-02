import { useState } from 'react';
import toast from 'react-hot-toast';
import { PartyPopper, Plus, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { CampaignCard } from '../../components/offers/CampaignBanner';
import { Choice, ONLY_SUPER, Services, Text } from '../../components/admin/fields';
import { Badge, Sheet, Skeleton, useLoad } from '../../components/ridemate/ui';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { deleteCampaign, getCampaigns, saveCampaign, uploadCampaignPicture } from '../../services/couponService';
import { THEMES, fromIndiaInput, offerDay, toIndiaInput } from '../../utils/offers';

const MAX_PICTURE = 1024 * 1024;
const NEW = { theme: 'custom', title: '', subtitle: '', button: 'See offers', link: '/offers', priority: 0, services: ['Train', 'Flight', 'RideMate'], coupon_id: '', image_wide: null, image_phone: null, is_active: false };

function Picture({ label, hint, value, onChange }) {
  const [busy, setBusy] = useState(false);
  async function choose(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_PICTURE) { toast.error('Choose a JPG, PNG or WEBP picture of at most 1 MB.'); return; }
    setBusy(true);
    const { data, error } = await uploadCampaignPicture(file);
    setBusy(false);
    if (error) toast.error(error); else onChange(data.path);
  }
  return (
    <div><span className="field-label">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="btn-secondary min-h-[44px] cursor-pointer focus-within:ring-2 focus-within:ring-ink">{busy ? 'Uploading...' : value ? 'Change picture' : 'Choose picture'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={choose} aria-label={label} /></label>
        {value ? <button type="button" className="text-sm font-semibold text-red-700 underline underline-offset-4" onClick={() => onChange(null)}>Remove</button> : null}
      </div><p className="mt-1 text-xs text-slate-600">{hint}</p>
    </div>
  );
}

function CampaignForm({ campaign, coupons, onClose, onSaved }) {
  const [f, setF] = useState(() => ({ ...NEW, ...campaign, subtitle: campaign.subtitle ?? '', coupon_id: campaign.coupon_id ?? '', starts: toIndiaInput(campaign.starts_at ?? new Date()), ends: toIndiaInput(campaign.ends_at) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const { error: failed } = await saveCampaign({ id: f.id ?? null, theme: f.theme, title: f.title, subtitle: f.subtitle, image_wide: f.image_wide, image_phone: f.image_phone, coupon_id: f.coupon_id, starts_at: fromIndiaInput(f.starts), ends_at: fromIndiaInput(f.ends), button: f.button, link: f.link, priority: Number(f.priority) || 0, services: f.services, is_active: f.is_active });
    setBusy(false);
    if (failed) { setError(failed); return; }
    toast.success('Campaign saved.');
    onSaved();
  }
  const code = coupons.find((c) => c.id === f.coupon_id)?.code;
  return (
    <Sheet open wide title={f.id ? 'Edit campaign' : 'New campaign'} onClose={onClose} footer={<><button type="submit" form="campaign-form" disabled={busy} className="btn-primary">{busy ? 'Saving...' : 'Save campaign'}</button><button type="button" onClick={onClose} className="btn-secondary">Cancel</button></>}>
      <form id="campaign-form" onSubmit={submit} className="space-y-5">
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
        <div><p className="field-label">Preview</p><CampaignCard preview campaign={{ ...f, title: f.title || 'Title of the campaign', code, ends_at: fromIndiaInput(f.ends) }} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice label="Style" value={f.theme} onChange={set('theme')} options={THEMES} />
          <Choice label="Coupon (optional)" value={f.coupon_id} onChange={set('coupon_id')} options={{ '': 'No coupon', ...Object.fromEntries(coupons.map((c) => [c.id, `${c.code}, ${c.name}`])) }} hint="The code is shown only while the coupon is on." />
          <Text className="sm:col-span-2" label="Title" required minLength={3} maxLength={60} value={f.title} onChange={set('title')} />
          <Text className="sm:col-span-2" label="Subtitle" maxLength={140} value={f.subtitle} onChange={set('subtitle')} />
          <Text label="Starts (Indian time)" required type="datetime-local" value={f.starts} onChange={set('starts')} /><Text label="Ends (Indian time)" required type="datetime-local" value={f.ends} onChange={set('ends')} hint="After this it disappears by itself." />
          <Text label="Text on the button" required maxLength={30} value={f.button} onChange={set('button')} /><Text label="Page it opens" required maxLength={150} pattern="/.*" value={f.link} onChange={set('link')} hint="For example /offers or /ridemate" />
          <Text label="Priority" type="number" min="0" max="100" value={f.priority} onChange={set('priority')} hint="The highest number is shown first." />
        </div>
        <Services value={f.services} onChange={set('services')} />
        <div className="grid gap-4 sm:grid-cols-2"><Picture label="Wide picture (optional)" hint="About 1600 x 500, at most 1 MB. Without a picture the drawing of the style is used." value={f.image_wide} onChange={set('image_wide')} /><Picture label="Phone picture (optional)" hint="About 800 x 600, at most 1 MB" value={f.image_phone} onChange={set('image_phone')} /></div>
      </form>
    </Sheet>
  );
}

function stateOf(c) {
  if (!c.is_active) return ['Off', 'grey'];
  if (new Date(c.ends_at) <= new Date()) return ['Ended', 'grey'];
  return new Date(c.starts_at) > new Date() ? ['Starts later', 'blue'] : ['Shown now', 'green'];
}

export default function AdminCampaignsPage() {
  useDocumentTitle('Campaigns');
  const { loading, data, error, reload } = useLoad(getCampaigns);
  const [open, setOpen] = useState(null);
  const [ask, setAsk] = useState(null); // { campaign, action }
  const [busy, setBusy] = useState(false);
  async function run() {
    const { campaign: c, action } = ask;
    setBusy(true);
    const { error: failed } = action === 'delete' ? await deleteCampaign(c.id) : await saveCampaign({ ...c, is_active: !c.is_active });
    setBusy(false); setAsk(null);
    if (failed) { toast.error(failed); return; }
    toast.success(action === 'delete' ? 'Campaign deleted.' : c.is_active ? 'Campaign is off.' : 'Campaign is on.');
    reload();
  }
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-bold text-ink">Campaigns</h1><p className="mt-1 max-w-2xl text-slate-600">Banners for the home page, the dashboard and the Offers page. They start and end by themselves.</p></div>
        {data?.can_change ? <button type="button" onClick={() => setOpen({})} className="btn-primary"><Plus className="h-4 w-4" aria-hidden="true" />New campaign</button> : null}
      </header>
      {data && !data.can_change ? <p className="text-sm text-slate-600">{ONLY_SUPER}</p> : null}
      {loading ? <Skeleton n={2} className="h-52" /> : error ? <ErrorState message={error} onRetry={reload} /> : data.campaigns.length ? (
        <ul className="grid gap-5 xl:grid-cols-2">{data.campaigns.map((c) => {
          const [label, tone] = stateOf(c);
          return (
            <li key={c.id} className="card-surface overflow-hidden">
              <CampaignCard preview campaign={c} className="rounded-b-none" />
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div><Badge tone={tone}>{label}</Badge><p className="mt-1.5 text-sm text-slate-600">{THEMES[c.theme]} · {offerDay(c.starts_at)} to {offerDay(c.ends_at)} · Priority {c.priority}</p></div>
                {data.can_change ? <div className="flex flex-wrap gap-2">
                  {c.is_active ? null : <button type="button" onClick={() => setAsk({ campaign: c, action: 'delete' })} aria-label={`Delete ${c.title}`} className="btn-secondary min-h-[44px] px-3"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
                  <button type="button" onClick={() => setOpen(c)} aria-label={`Edit ${c.title}`} className="btn-secondary min-h-[44px]">Edit</button>
                  <button type="button" onClick={() => setAsk({ campaign: c, action: 'switch' })} aria-label={`${c.is_active ? 'Turn off' : 'Turn on'} ${c.title}`} className={`min-h-[44px] ${c.is_active ? 'btn-secondary' : 'btn-brand'}`}>{c.is_active ? 'Turn off' : 'Turn on'}</button>
                </div> : null}
              </div>
            </li>
          );
        })}</ul>
      ) : <EmptyState icon={PartyPopper} title="No campaigns" description="Make one for a season or for a coupon." />}
      {open ? <CampaignForm campaign={open} coupons={data.coupons} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} /> : null}
      <ConfirmDialog open={Boolean(ask)} busy={busy} onConfirm={run} onCancel={() => setAsk(null)}
        title={ask?.action === 'delete' ? 'Delete this campaign?' : ask?.campaign.is_active ? 'Turn this campaign off?' : 'Turn this campaign on?'}
        message={ask?.action === 'delete' ? 'It cannot be brought back.' : ask?.campaign.is_active ? 'Visitors no longer see it.' : `Everybody sees it on the website from ${ask ? offerDay(ask.campaign.starts_at) : ''} to ${ask ? offerDay(ask.campaign.ends_at) : ''}.`}
        confirmLabel={ask?.action === 'delete' ? 'Delete' : ask?.campaign.is_active ? 'Turn off' : 'Turn on'} />
    </div>
  );
}
