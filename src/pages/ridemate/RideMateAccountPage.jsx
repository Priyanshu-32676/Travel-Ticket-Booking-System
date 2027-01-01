import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Car, Database, DoorOpen, FileText, Flag, Gauge, HeartPulse, IdCard, LifeBuoy, MapPin, Pencil, Phone, Route, ShieldCheck, Star, Trash2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { Fold, Group, Row } from '../../components/ridemate/Group';
import RideCommunities from '../../components/ridemate/RideCommunities';
import RideInvite from '../../components/ridemate/RideInvite';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideReportForm from '../../components/ridemate/RideReportForm';
import { askToRemovePlace, askToSavePlace, useSavedPlaces } from '../../components/ridemate/RideSavedPlaces';
import { askToRemoveRoute, askToSaveRoute, useSavedRoutes } from '../../components/ridemate/RideSavedRoutes';
import { Avatar, Badge, Button, Empty, Failed, Sheet, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { consentPoints } from '../../content/ridemate/consent';
import { getMyRideReviews, submitRideReport } from '../../services/rideBookingService';
import { deactivateRideMembership, exportMyRideData, getMyRideProfile, updateRideProfile } from '../../services/rideMemberService';
import { formatDay } from '../../utils/rideFormat';
import { isSameLocation } from '../../utils/rideOffer';
import { BRAND } from '../../config/brand';

const P = '/customer/ridemate';
const STATUS = { active: ['green', 'Verified member'], pending: ['amber', 'Verification pending'], rejected: ['red', 'Changes needed'], suspended: ['red', 'Suspended'], deactivated: ['grey', 'Left RideMate'] };
const load = async () => {
  const [p, r] = await Promise.all([getMyRideProfile(), getMyRideReviews()]);
  return { data: { profile: p.data, reviews: r.data }, error: p.error };
};
const iconButton = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-rose-700 hover:bg-rose-50';

export default function RideMateAccountPage() {
  const user = useContext(AuthContext)?.user;
  const navigate = useNavigate();
  const { loading, data, error, reload } = useLoad(load);
  const places = useSavedPlaces(Boolean(user));
  const routes = useSavedRoutes(Boolean(user));
  const [adding, setAdding] = useState(''); // 'place' | 'route'
  const [copying, setCopying] = useState(false);
  const [about, setAbout] = useState(null); // the booking of a review that breaks the rules
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);

  if (loading) return <Skeleton n={3} className="h-40" />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { profile, reviews } = data;
  if (!profile?.membership_status) return <Empty title="You have not joined RideMate yet" action={<Button to={`${P}/join`}>Join RideMate</Button>} />;

  async function rename() {
    const name = await ask({ title: 'Change your display name', text: 'Drivers and passengers see this name. Use your real first name.', input: { label: 'Display name', value: profile.display_name, min: 2, max: 60 }, confirm: 'Save' });
    if (!name) return;
    const { error: failed } = await updateRideProfile({ displayName: name });
    if (failed) toast.error(failed); else { toast.success('Name saved'); reload(); }
  }
  async function leave() {
    if (!await ask({ title: 'Leave RideMate?', text: `You cannot book or offer rides any more, and only our team can bring your membership back. Your ${BRAND} account for trains, buses and flights stays as it is.`, confirm: 'Leave RideMate', cancel: 'Stay', danger: true })) return;
    const { error: failed } = await deactivateRideMembership();
    if (failed) toast.error(failed); else { toast.success('You left RideMate'); navigate('/customer'); }
  }
  // The file is made in the browser from the member's own rows. It asks for the password again if the sign-in is old.
  async function download() {
    setCopying(true);
    const { data: copy, error: failed } = await exportMyRideData();
    setCopying(false);
    if (failed) { toast.error(failed); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'my-ridemate-data.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast.success('Your copy is saved. Keep it private.');
  }
  async function askToDelete() {
    if (!await ask({ title: 'Ask us to delete your data?', text: 'We check that no ride, payment or complaint is open and tell you what was deleted and what the law makes us keep. Your membership ends.', points: consentPoints('complaint'), confirm: 'Send request', danger: true })) return;
    const { data: sent, error: failed } = await submitRideReport({ category: 'other', details: 'Delete my data (sent from the account page)' });
    if (failed) toast.error(failed); else toast.success(`Request ${sent.report_reference} is sent. You see the answer in the Safety Centre.`);
  }
  function close() { setAdding(''); setFrom(null); setTo(null); }
  async function save() {
    const [kind, a, b] = [adding, from, to];
    close(); // one dialog at a time
    if (kind === 'route') await askToSaveRoute(a, b); else await askToSavePlace(a);
  }
  const average = reviews.length ? (reviews.reduce((n, r) => n + r.rating, 0) / reviews.length).toFixed(1) : null;
  const complete = from && (adding === 'place' || (to && !isSameLocation(from, to)));
  return (
    <>
      <h1 className="sr-only">Profile</h1>
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      <div className="v-me on-dark">
        <Avatar name={profile.display_name} className="h-20 w-20 text-2xl" />
        <div className="min-w-0 flex-1"><p className="v-me-name">{profile.display_name}</p><div className="mt-2 flex flex-wrap items-center gap-2"><Badge tone={STATUS[profile.membership_status]?.[0]}>{STATUS[profile.membership_status]?.[1]}</Badge>{average ? <span className="inline-flex items-center gap-1 text-sm font-bold text-white"><Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true" />{average}</span> : null}</div></div>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Group title="You" tone="sun">
            <Row icon={Pencil} label="Name" hint={profile.display_name} onClick={rename} />
            <Row icon={Phone} label="Phone and email" to="/customer/profile" />
            <Row icon={ShieldCheck} label="Verification" hint="Your ID and your status" to={`${P}/verification`} />
            <Fold id="reviews" icon={Star} label="Reviews about me" hint={reviews.length ? `${reviews.length} review${reviews.length > 1 ? 's' : ''}` : 'None yet'}>
              {reviews.length ? (
                <ul className="divide-y divide-slate-100">{reviews.map((r) => <li key={r.id} className="py-3 text-sm first:pt-0"><p className="flex items-center justify-between gap-3"><span className="inline-flex items-center gap-1 font-semibold text-ink"><Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true" />{r.rating} of 5</span><span className="text-slate-600">{formatDay(r.created_at)}</span></p>{r.comment ? <p className="mt-1 text-slate-700">{r.comment}</p> : null}<p className="mt-1 text-slate-600">As {r.as}, {r.pickup_name} to {r.drop_name}</p>{r.comment && r.booking_id ? <Button small variant="quiet" icon={Flag} className="-ml-3" onClick={() => setAbout(r.booking_id)}>Report this review</Button> : null}</li>)}</ul>
              ) : <p className="text-sm text-slate-600">No reviews yet. They appear after both people have rated, or after 7 days.</p>}
            </Fold>
          </Group>
          <Group title="Driving" tone="sky">
            <Row icon={Gauge} label="Driver dashboard" hint="Seat requests and your rides" to={`${P}/drive`} />
            <Row icon={Car} label="My vehicles" to={`${P}/vehicles`} />
            <Row icon={IdCard} label="Driving documents" hint="Licence, registration, insurance" to={`${P}/verification`} />
          </Group>
          <Group title="Places" tone="leaf">
            <Fold id="places" icon={MapPin} label="Saved places" hint={places?.length ? places.map((p) => p.label).join(', ') : 'Home, college, work'}>
              {!places ? <Skeleton n={1} className="h-14" /> : places.length ? <ul className="divide-y divide-slate-100">{places.map((p) => <li key={p.id} className="flex items-center gap-3 py-1 text-sm"><span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{p.label}</span><span className="block truncate text-slate-600">{p.name}</span></span><button type="button" aria-label={`Remove ${p.label}`} onClick={() => askToRemovePlace(p)} className={iconButton}><Trash2 className="h-5 w-5" /></button></li>)}</ul> : <p className="text-sm text-slate-600">No places yet. Only you can see them.</p>}
              {places && places.length < 5 ? <Button small variant="secondary" className="mt-3" onClick={() => setAdding('place')}>Add a place</Button> : null}
            </Fold>
            <Fold id="routes" icon={Route} label="Saved routes" hint={routes?.length ? routes.map((r) => r.label).join(', ') : 'One tap fills both places'}>
              {!routes ? <Skeleton n={1} className="h-14" /> : routes.length ? <ul className="divide-y divide-slate-100">{routes.map((r) => <li key={r.id} className="flex items-center gap-3 py-1 text-sm"><span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{r.label}</span><span className="block truncate text-slate-600">{r.from.displayName} to {r.to.displayName}</span></span><button type="button" aria-label={`Remove ${r.label}`} onClick={() => askToRemoveRoute(r)} className={iconButton}><Trash2 className="h-5 w-5" /></button></li>)}</ul> : <p className="text-sm text-slate-600">No routes yet. Add one you travel often.</p>}
              {routes && routes.length < 5 ? <Button small variant="secondary" className="mt-3" onClick={() => setAdding('route')}>Add a route</Button> : null}
            </Fold>
          </Group>
        </div>
        <div className="space-y-6">
          <Group title="Money and messages" tone="dusk">
            <Row icon={Wallet} label="Payment history" to={`${P}/payments`} />
            <Row icon={Bell} label="Notifications" hint="E-mail, browser notices and reminders" to={`${P}/notifications?settings=1`} />
          </Group>
          <Group title="Safety and help" tone="leaf">
            <Row icon={HeartPulse} label="Emergency contacts" to={`${P}/safety#contacts`} />
            <Row icon={LifeBuoy} label="Safety Centre" hint="Complaints, blocked members, help" to={`${P}/safety`} />
            <Row icon={FileText} label="Policies" to="/ridemate/policies" />
          </Group>
          <RideCommunities />
          {['pending', 'active'].includes(profile.membership_status) ? <RideInvite /> : null}
          <Group title="Privacy" tone="sky">
            <Fold id="data" icon={Database} label="My data" hint="A copy, or ask us to delete it">
              <p className="mb-3 text-sm text-slate-700">A copy of your RideMate data, without the pictures of your documents.</p>
              <div className="flex flex-wrap gap-2"><Button small variant="secondary" busy={copying} onClick={download}>Download my data</Button><Button small variant="quiet" className="!text-rose-700" onClick={askToDelete}>Ask to delete my data</Button></div>
            </Fold>
            {['deactivated', 'suspended'].includes(profile.membership_status) ? null : <Row icon={DoorOpen} label="Leave RideMate" hint={`Your ${BRAND} account stays`} onClick={leave} />}
            <Row icon={Trash2} danger label={`Delete my ${BRAND} account`} to="/delete-account" />
          </Group>
        </div>
      </div>
      <Sheet open={Boolean(about)} title="Report a review" onClose={() => setAbout(null)}><RideReportForm bookingId={about} only="review" /></Sheet>
      <Sheet open={Boolean(adding)} title={adding === 'route' ? 'Add a route' : 'Add a place'} onClose={close} footer={<Button className="flex-1" disabled={!complete} onClick={save}>Continue</Button>}>
        <div className="min-h-[18rem] space-y-3">
          <RideLocationSelector value={from} onChange={setFrom} placeholder={adding === 'route' ? 'Where from?' : 'Search an address'} ariaLabel={adding === 'route' ? 'Start of the route' : 'Place'} />
          {adding === 'route' ? <RideLocationSelector value={to} onChange={setTo} placeholder="Where to?" ariaLabel="End of the route" kind="destination" /> : null}
        </div>
      </Sheet>
    </>
  );
}
