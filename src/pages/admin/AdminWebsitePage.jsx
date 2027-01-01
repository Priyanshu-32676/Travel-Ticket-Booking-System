import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowUp } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import { Box, ONLY_SUPER, Text } from '../../components/admin/fields';
import { Skeleton, useLoad } from '../../components/ridemate/ui';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCampaigns, saveSiteSettings } from '../../services/couponService';

const SERVICES = { train: 'Train', flight: 'Flight', bus: 'Bus', ridemate: 'RideMate (bike and car pooling)' };
const ORDER = Object.keys(SERVICES);
const LINKS = [['instagram', 'Instagram', 'https://www.instagram.com/...'], ['facebook', 'Facebook', 'https://www.facebook.com/...'], ['x', 'X', 'https://x.com/...'], ['youtube', 'YouTube', 'https://www.youtube.com/@...'], ['linkedin', 'LinkedIn', 'https://www.linkedin.com/company/...'], ['app_url', 'Android app on Google Play', 'https://play.google.com/store/apps/details?id=...']];

export default function AdminWebsitePage() {
  useDocumentTitle('Website and app');
  const { loading, data, error, reload } = useLoad(getCampaigns);
  const { retry } = useAgencySettings();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ ...data.site, featured: [...new Set([...(data.site.featured ?? []), ...ORDER])] }); }, [data]);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !f) return <Skeleton n={3} className="h-40" />;
  const bind = (k) => ({ value: f[k] ?? '', onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const up = (i) => setF((x) => { const l = [...x.featured]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; return { ...x, featured: l }; });
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const { error: failed } = await saveSiteSettings(f);
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success('Saved. Visitors see it when they open the website again.');
    reload(); retry();
  }
  return (
    <form onSubmit={submit} className="a-two">
      <div><h1 className="text-3xl font-bold text-ink">Website and app</h1><p className="mt-1 text-slate-600">Short messages, contact details and links that visitors see. Phone, e-mail, address and the bus switch are under <Link className="font-semibold text-action-700 underline underline-offset-4" to="/admin/settings">Settings</Link>, banners under <Link className="font-semibold text-action-700 underline underline-offset-4" to="/admin/campaigns">Campaigns</Link>.</p></div>
      {data.can_change ? null : <p className="a-all text-sm text-slate-600">{ONLY_SUPER}</p>}
      <Box title="Messages" text="Plain text of at most 200 letters. An empty field shows nothing.">
        <Text label="Announcement" maxLength={200} {...bind('announcement')} hint="A small note at the bottom of every page. Visitors can close it." />
        <Text label="Maintenance notice" maxLength={200} {...bind('maintenance')} hint="Shown instead of the announcement, in yellow. It does not close the website." />
        <Text label="Text for buses while they are closed" maxLength={200} {...bind('bus_text')} />
      </Box>
      <Box title="Contact">
        <div className="grid gap-4 sm:grid-cols-2"><Text label="WhatsApp number" type="tel" maxLength={20} {...bind('whatsapp')} hint="10 digits. Shown on the contact page and at the bottom of the website." /><Text label="Working hours" maxLength={200} placeholder="Monday to Saturday, 9 am to 8 pm" {...bind('hours')} /></div>
      </Box>
      <Box title="Links" text="Only addresses that you fill in are shown."><div className="grid gap-4 sm:grid-cols-2">{LINKS.map(([k, label, placeholder]) => <Text key={k} label={label} type="url" maxLength={200} placeholder={placeholder} {...bind(k)} />)}</div></Box>
      <Box title="Order of the services" text="The first two are shown large on the home page.">
        <ol className="space-y-2">{f.featured.map((s, i) => <li key={s} className="flex min-h-[48px] items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-ink"><span>{i + 1}. {SERVICES[s]}</span>{i ? <button type="button" onClick={() => up(i)} aria-label={`Move ${SERVICES[s]} up`} className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-100"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button> : null}</li>)}</ol>
      </Box>
      {data.can_change ? <button type="submit" disabled={busy} className="btn-primary a-all justify-self-start">{busy ? 'Saving...' : 'Save'}</button> : null}
    </form>
  );
}
