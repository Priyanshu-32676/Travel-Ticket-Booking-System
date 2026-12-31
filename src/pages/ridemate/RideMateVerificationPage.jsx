import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { Badge, Button, Card, Empty, Failed, Field, Notice, PageTitle, Skeleton, useLoad } from '../../components/ridemate/ui';
import { getAvailableRideColleges, submitCollegeVerification } from '../../services/rideCollegeService';
import { getMyRideDocuments } from '../../services/rideDocumentService';
import { getMyRideProfile, getRideEligibility } from '../../services/rideMemberService';
import { getMyRideVehicles } from '../../services/rideVehicleService';
import { driverSteps, memberSteps } from '../../utils/rideOnboarding';

const loadAll = async () => {
  const [p, e, d, v, c] = await Promise.all([getMyRideProfile(), getRideEligibility(), getMyRideDocuments(), getMyRideVehicles(), getAvailableRideColleges()]);
  return { data: { profile: p.data, eligibility: e.data, documents: d.data, vehicles: v.data, colleges: c.data }, error: p.error || d.error };
};

export default function RideMateVerificationPage() {
  const { loading, data, error, reload } = useLoad(loadAll);
  const { hash } = useLocation();
  const [college, setCollege] = useState({ id: '', student: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' }); }, [data, hash]);
  const uploaded = useCallback(() => { reload(); }, [reload]);

  async function sendCollege(e) {
    e.preventDefault();
    setBusy(true);
    const { error: failed } = await submitCollegeVerification({ collegeId: college.id, studentIdNumber: college.student.trim() });
    setBusy(false);
    if (failed) { toast.error(/duplicate/i.test(failed) ? 'You have already sent this. Our team will check it.' : failed); return; }
    toast.success('Sent. Our team will check it.');
    setCollege({ id: '', student: '' });
  }

  if (loading) return <Skeleton n={3} className="h-40" />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { profile, documents, vehicles, colleges, eligibility } = data;
  if (!profile?.membership_status) return <Empty icon={ShieldCheck} title="You have not joined RideMate yet" text="Join first, then upload your documents here." action={<Button to="/customer/ridemate/join">Join RideMate</Button>} />;
  const wantsToDrive = vehicles.length > 0 || documents.some((d) => d.doc_category === 'driving_licence');
  const status = profile.membership_status;
  return (
    <>
      <PageTitle title="Verification" text="Everyone in RideMate is checked before the first ride." action={status === 'active' ? <Badge tone="green" icon={ShieldCheck}>Verified member</Badge> : null} />
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {status === 'suspended' ? <Notice tone="red" className="mb-5" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
      {status === 'deactivated' ? <Notice className="mb-5" title="You left RideMate">Contact us if you want to use it again.</Notice> : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <Card title="Your progress"><RideChecklist steps={wantsToDrive ? driverSteps(profile, documents, vehicles) : memberSteps(profile, documents)} links={false} /></Card>
          <Notice tone="blue" title="How we confirm your phone">We call the number in your YatraSetu profile. We never ask for an OTP, a password or money. <Button to="/customer/profile" variant="quiet" small className="!min-h-0 !p-0 underline">Check my number</Button></Notice>
        </div>
        <div className="space-y-5 lg:col-span-7">
          <Card title="Everyone"><RideDocUpload docCategory="identity_age" documents={documents} onUploaded={uploaded} /></Card>
          <Card title="Drivers" text="Only needed when you offer rides.">
            <div className="divide-y divide-slate-100">
              <RideDocUpload docCategory="driving_licence" documents={documents} requireExpiry onUploaded={uploaded} />
              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"><p className="text-slate-700">{vehicles.length ? 'The registration certificate and insurance are with each vehicle.' : 'Add your vehicle with its registration certificate and insurance.'}</p><Button small variant="secondary" to={vehicles.length ? '/customer/ridemate/vehicles' : '/customer/ridemate/vehicles/new'}>{vehicles.length ? 'My vehicles' : 'Add vehicle'}</Button></div>
            </div>
          </Card>
          <Card title="College (optional)" text="Only for rides that a college limits to its own students." action={eligibility?.college_verified ? <Badge tone="green">Verified</Badge> : null}>
            {eligibility?.college_verified ? <p className="text-sm text-slate-700">Your college is confirmed.</p> : colleges.length ? (
              <form onSubmit={sendCollege} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <Field label="College"><select value={college.id} onChange={(e) => setCollege({ ...college, id: e.target.value })} className="rm-input"><option value="">Choose your college</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}</select></Field>
                <Field label="Student ID number"><input value={college.student} maxLength={40} onChange={(e) => setCollege({ ...college, student: e.target.value })} className="rm-input" /></Field>
                <Button type="submit" variant="secondary" busy={busy} disabled={!college.id || !college.student.trim()} className="sm:col-span-2">Send for checking</Button>
              </form>
            ) : <p className="text-sm text-slate-700">No college has joined yet. You do not need this to use RideMate.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
