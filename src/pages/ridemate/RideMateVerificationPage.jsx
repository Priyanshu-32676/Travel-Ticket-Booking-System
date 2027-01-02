import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BadgeCheck, CarFront, ChevronDown, ClipboardList, GraduationCap, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideDetailsForm, { MEMBER_CATEGORY } from '../../components/ridemate/RideDetailsForm';
import RidePhoneCode from '../../components/ridemate/RidePhoneCode';
import RideDocUpload, { StateMark } from '../../components/ridemate/RideDocUpload';
import { Badge, Button, Card, Empty, Failed, Notice, PageTitle, Sheet, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { acceptRideDriverRules, getMyRideVerification, updateRideProfile } from '../../services/rideMemberService';
import { consentPoints } from '../../content/ridemate/consent';
import { formatRideTime } from '../../utils/rideFormat';
import { CHECK_STATUS, ITEMS, driverSteps, memberSteps, vehicleSteps } from '../../utils/rideOnboarding';
import { BRAND } from '../../config/brand';

const RULES = 'I carry my licence, RC, insurance and pollution certificate. I never drive tired or after alcohol, never use the phone while driving, keep to the speed limit, and never take more people than the vehicle allows. Everyone wears a helmet or seat belt. I ask for the ride code before we start, and I only share the running cost.';
const BADGES = [['member', BadgeCheck, 'Verified member'], ['student', GraduationCap, 'Verified student'], ['driver', CarFront, 'Verified driver']];
const EVENT = { SEND_DOCUMENT: 'You sent it', RESUBMIT_DOCUMENT: 'You sent a corrected copy', REVIEW_DOCUMENT_APPROVED: 'Approved', REVIEW_DOCUMENT_REJECTED: 'Not approved', REVIEW_DOCUMENT_RESUBMISSION_REQUIRED: 'New copy needed', REVIEW_DOCUMENT_SUSPENDED: 'Suspended', RESTORE_DOCUMENT: 'Approved again',
  EXPIRED: 'Ended', CONFIRM_PHONE: 'Confirmed', REVIEW_MEMBERSHIP_ACTIVE: 'Approved', REVIEW_MEMBERSHIP_REJECTED: 'Not approved', SUSPEND_MEMBER: 'Suspended', REINSTATE_MEMBER: 'Brought back', ADD_VEHICLE: 'Vehicle added', CORRECT_VEHICLE: 'You corrected it', REVIEW_VEHICLE_APPROVED: 'Approved',
  REVIEW_VEHICLE_REJECTED: 'Not approved', REVIEW_VEHICLE_RESUBMISSION_REQUIRED: 'Changes needed', REVIEW_VEHICLE_SUSPENDED: 'Suspended', RESTORE_VEHICLE: 'Approved again', REQUEST_DOCUMENT: 'Our team asked for it', REQUEST_FRESH_PHOTO: 'Our team asked for a new photo', CANCEL_REQUEST: 'No longer needed',
  CHANGE_IDENTITY: 'You changed your name or birth date', CHANGE_COLLEGE: 'You changed your college details' };
const NAMES = { ...ITEMS, identity_age: ITEMS.identity };

function Row({ check, text, action }) {
  const s = CHECK_STATUS[check.status];
  return (
    <div className="flex items-center gap-3 py-3 text-sm">
      <StateMark tone={s.tone} icon={ClipboardList} />
      <div className="min-w-0 flex-1"><p className="font-semibold text-ink">{ITEMS[check.item].label}</p><p className="text-slate-600">{text}</p></div>
      <div className="flex shrink-0 items-center gap-2"><Badge tone={s.tone} className="max-sm:sr-only">{s.label}</Badge>{action}</div>
    </div>
  );
}

export default function RideMateVerificationPage() {
  const { loading, data: v, error, reload } = useLoad(useCallback(() => getMyRideVerification(), []));
  const { hash } = useLocation();
  const [editing, setEditing] = useState(false);
  const ready = Boolean(v);
  useEffect(() => { if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' }); }, [ready, hash]);

  async function save({ displayName, details }) {
    const { error: failed } = await updateRideProfile({ displayName, details });
    if (failed) return failed;
    toast.success('Details saved');
    setEditing(false);
    reload();
    return '';
  }
  async function rules() {
    if (!await ask({ title: 'Driver safety rules', text: RULES, points: consentPoints('driver'), confirm: 'I accept these rules' })) return;
    const { error: failed } = await acceptRideDriverRules();
    if (failed) toast.error(failed); else { toast.success('Thank you'); reload(); }
  }

  if (loading) return <Skeleton n={3} className="h-40" />;
  if (!v) return <Failed message={error} onRetry={reload} />;
  const { profile } = v;
  if (!profile?.membership_status) return <Empty icon={ShieldCheck} title="Your RideMate profile is not complete" text="Start with your name, date of birth and city. Then send a photo of you and one ID here. Our team checks them before your first ride." action={<Button to="/customer/ridemate/join">Add my details</Button>} />;
  const find = (list, item) => list.find((c) => c.item === item);
  const wanted = (category) => v.requests.find((r) => !r.vehicle_id && r.category === category);
  const closed = ['suspended', 'deactivated'].includes(profile.membership_status);
  const wantsToDrive = v.vehicles.length > 0 || find(v.driver, 'driving_licence').status !== 'not_submitted';
  const steps = wantsToDrive ? driverSteps(v) : memberSteps(v);
  const upload = (list, item) => { const c = find(list, item); return c ? <RideDocUpload key={item} check={c} request={wanted(ITEMS[item].category)} onUploaded={reload} /> : null; };
  const details = find(v.member, 'profile');
  const phone = find(v.member, 'phone');
  const extra = v.requests.filter((r) => !r.vehicle_id && r.category === 'additional');
  const earned = BADGES.filter(([k]) => v.badges[k]);
  const student = profile.member_category === 'college_student';
  return (
    <>
      <PageTitle title="Verification" text="A person from our team checks every member before the first ride. This is not a check by the government, and no promise about how someone drives or behaves." action={earned.length ? <div className="flex flex-wrap gap-2">{earned.map(([k, Icon, l]) => <Badge key={k} tone="green" icon={Icon}>{l}</Badge>)}</div> : null} />
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {profile.membership_status === 'suspended' ? <Notice tone="red" className="mb-5" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
      {profile.membership_status === 'deactivated' ? <Notice className="mb-5" title="You left RideMate">Contact us if you want to use it again.</Notice> : null}
      {v.rides_to_fix ? <Notice tone="red" className="mb-5" title={`${v.rides_to_fix} of your rides cannot start`}>Your papers no longer cover the date. Send the new ones, and the ride is free again after we approve them.</Notice> : null}
      {closed ? null : v.requests.length ? <Notice tone="amber" className="mb-5" title="Our team needs something from you"><ul className="list-disc space-y-1 pl-4">{v.requests.map((r) => <li key={r.id}>{r.instructions}{r.vehicle_id ? <> <Button variant="quiet" small className="!-my-2 !min-h-0 !px-0 !py-2 underline" to={`/customer/ridemate/vehicles#v${r.vehicle_id}`}>Open vehicle</Button></> : null}</li>)}</ul></Notice> : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <Card title="Your progress" className="v-progress"><RideChecklist steps={steps} links={false} short /></Card>
          <Notice tone="blue" title="How we confirm your phone">We call the number in your {BRAND} profile. We never ask for a code, a password or money on the phone.</Notice>
          {v.history.length ? (
            <details className="rm-card group p-4 text-sm sm:p-5"><summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-ink [&::-webkit-details-marker]:hidden">History<ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
              <ol className="mt-3 space-y-3">{v.history.map((h, i) => <li key={`${h.created_at}${i}`}><p className="flex justify-between gap-3"><span className="font-semibold text-ink">{NAMES[h.item]?.label ?? 'Vehicle'}: {EVENT[h.action] ?? 'Updated'}</span><span className="shrink-0 text-slate-600">{formatRideTime(h.created_at)}</span></p>{h.reason && /REJECTED|SUSPEND|RESUBMISSION|REQUEST/.test(h.action) ? <p className="text-slate-600">{h.reason}</p> : null}</li>)}</ol>
            </details>
          ) : null}
        </div>
        {closed ? null : (
          <div className="space-y-5 lg:col-span-7">
            <Card title="Everyone">
              <div className="divide-y divide-slate-100">
                <Row check={details} text={details.status === 'approved' ? `${profile.legal_name}, ${profile.city}. ${MEMBER_CATEGORY[profile.member_category]}.` : ITEMS.profile.need} action={<Button small variant={details.status === 'approved' ? 'secondary' : 'primary'} onClick={() => setEditing(true)}>{details.status === 'approved' ? 'Change' : 'Fill in'}</Button>} />
                {upload(v.member, 'profile_photo')}
                {upload(v.member, 'identity')}
                <Row check={phone} text={v.phone ? `${v.phone}. ${phone.status === 'approved' ? 'Confirmed.' : 'We will call this number.'}` : ITEMS.phone.need} action={<Button small variant={v.phone ? 'secondary' : 'primary'} to="/customer/profile">{v.phone ? 'Change' : 'Add number'}</Button>} />
                {v.phone && phone.status !== 'approved' ? <RidePhoneCode onDone={reload} /> : null}
                {extra.map((r) => <RideDocUpload key={r.id} check={{ item: 'additional', status: 'not_submitted' }} request={r} onUploaded={reload} />)}
              </div>
            </Card>
            {student ? (
              <Card title="Student" text="For the student badge. You can use RideMate without it." action={v.badges.student ? <Badge tone="green">Verified</Badge> : null}>
                <div className="divide-y divide-slate-100">
                  <Row check={find(v.student_checks, 'student_details')} text={v.student ? `${v.student.college_name}, ${v.student.course}, year ${v.student.academic_year}` : ITEMS.student_details.need} action={<Button small variant="secondary" onClick={() => setEditing(true)}>Change</Button>} />
                  {upload(v.student_checks, 'college_id')}
                </div>
              </Card>
            ) : null}
            <Card title="Drivers" text="Only needed when you offer rides.">
              <div className="divide-y divide-slate-100">
                {upload(v.driver, 'driving_licence')}
                <Row check={find(v.driver, 'driver_guidelines')} text={find(v.driver, 'driver_guidelines').status === 'approved' ? 'You accepted them.' : ITEMS.driver_guidelines.need} action={<Button small variant={find(v.driver, 'driver_guidelines').status === 'approved' ? 'secondary' : 'primary'} onClick={rules}>Read</Button>} />
                {v.vehicles.map((x) => { const l = vehicleSteps(x); const done = l.filter((s) => s.state === 'done').length; return <div key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"><div><p className="font-semibold text-ink">{x.manufacturer} {x.model}</p><p className="text-slate-600">{done} of {l.length} approved</p></div><Button small variant="secondary" to={`/customer/ridemate/vehicles#v${x.id}`}>Open vehicle</Button></div>; })}
                {v.vehicles.length ? null : <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"><p className="text-slate-700">Then add your vehicle, its papers and photos.</p><Button small variant="secondary" to="/customer/ridemate/vehicles/new">Add vehicle</Button></div>}
              </div>
            </Card>
          </div>
        )}
      </div>
      <Sheet open={editing} title="Personal details" onClose={() => setEditing(false)}>
        <RideDetailsForm profile={profile} student={v.student} submitLabel="Save" onSubmit={save} note={profile.identity_verification_status === 'approved' ? 'If you change your full name or date of birth, we check your ID again before the next ride.' : null} />
      </Sheet>
    </>
  );
}
