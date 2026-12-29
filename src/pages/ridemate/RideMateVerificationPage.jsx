import { useEffect, useState } from 'react';
import { ShieldCheck, PhoneOff, GraduationCap } from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { DEV_PREVIEW_DATA, isDevPreviewActive } from '../../services/rideDevPreview';
import { getMyRideProfile, getRideEligibility } from '../../services/rideMemberService';
import { formatDocCategory, getMyRideDocuments } from '../../services/rideDocumentService';
import { getAvailableRideColleges, submitCollegeVerification } from '../../services/rideCollegeService';

export default function RideMateVerificationPage() {
  const [profile, setProfile] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [docs, setDocs] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [selectedCollege, setSelectedCollege] = useState('');
  const [studentId, setStudentId] = useState('');
  const [collegeEmail, setCollegeEmail] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    if (isDevPreviewActive()) {
      setProfile(DEV_PREVIEW_DATA.profile);
      setEligibility(DEV_PREVIEW_DATA.eligibility);
      setDocs(DEV_PREVIEW_DATA.documents);
      setColleges([]);
      setLoading(false);
      return;
    }
    const [p, e, d, c] = await Promise.all([
      getMyRideProfile(),
      getRideEligibility(),
      getMyRideDocuments(),
      getAvailableRideColleges(),
    ]);
    setProfile(p.data);
    setEligibility(e.data);
    setDocs(d.data || []);
    setColleges(c.data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCollegeSubmit(e) {
    e.preventDefault();
    if (!selectedCollege || !studentId) return;
    const { error } = await submitCollegeVerification({
      collegeId: selectedCollege,
      studentIdNumber: studentId,
      collegeEmail: collegeEmail || null,
    });
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('College verification submitted!');
    setStudentId('');
    setCollegeEmail('');
    loadAll();
  }

  if (loading) return <div className="p-8 text-center text-sm text-slate-600">Loading verification centre...</div>;

  return (
    <RideMateLayout previewMode={isDevPreviewActive()}>
      <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">RideMate Verification Centre</h1>
        <p className="mt-1 text-sm text-slate-600">
          Membership: <strong className="capitalize">{profile?.membership_status ?? 'Not registered'}</strong> &bull;
          Passenger Eligible: <strong>{eligibility?.passenger_eligible ? 'Yes' : 'Pending'}</strong>
        </p>
      </div>

      {/* Mobile OTP Unavailable State */}
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex items-start gap-3">
          <PhoneOff className="mt-0.5 h-5 w-5 text-amber-700" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-amber-900">Mobile OTP Verification Unavailable</h2>
            <p className="mt-1 text-xs text-amber-800">
              SMS OTP delivery is not yet configured for this environment. You can still submit your identity and vehicle documents; active ride participation requires verified mobile OTP once enabled.
            </p>
          </div>
        </div>
      </section>

      {/* Identity & Driving Licence Uploads */}
      <section className="grid gap-4 sm:grid-cols-2">
        <RideDocUpload docCategory="identity_age" label="Identity & Age Proof (18+)" onUploaded={loadAll} />
        <RideDocUpload docCategory="driving_licence" label="Driving Licence (Vehicle Owners)" requireExpiry onUploaded={loadAll} />
      </section>

      {/* Optional College Verification */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-brand-800" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Optional College Verification</h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Optional for public rides. Required only if you want to join or offer college-restricted rides.
        </p>
        <form onSubmit={handleCollegeSubmit} className="mt-4 grid gap-3 sm:grid-cols-3">
          <select value={selectedCollege} onChange={(e) => setSelectedCollege(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select Institution (Optional)</option>
            {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}
          </select>
          <input type="text" placeholder="Student ID" value={studentId} onChange={(e) => setStudentId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={!selectedCollege || !studentId} className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Submit College ID
          </button>
        </form>
      </section>

      {/* Submitted Documents */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Submitted Documents ({docs.length})</h2>
        </div>
        {docs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No documents uploaded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 text-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-semibold text-slate-900">{formatDocCategory(d.doc_category)}</span>
                  <span className="ml-2 text-xs text-slate-500">{d.file_name}</span>
                  {d.rejection_reason ? <p className="text-xs text-red-600">Reason: {d.rejection_reason}</p> : null}
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-800">{d.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </RideMateLayout>
  );
}
