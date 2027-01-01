import { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CarFront, IdCard, PhoneCall } from 'lucide-react';
import toast from 'react-hot-toast';
import RideDetailsForm from '../../components/ridemate/RideDetailsForm';
import { Skeleton, useLoad } from '../../components/ridemate/ui';
import { getMyRideProfile, registerRideMember } from '../../services/rideMemberService';
import { invitedBy, spendInvite } from '../../services/rideNoticeService';
import { BRAND } from '../../config/brand';

const NEXT = '/customer/ridemate/verification';
const AFTER = [
  [IdCard, 'Send your photo and one ID', 'Take them with your phone. Only our reviewers can see them.'], [PhoneCall, 'We confirm your phone number', `We call the number in your ${BRAND} profile.`],
  [CarFront, 'Want to drive? Add your licence and vehicle', 'You can do this now or later.'],
];

export default function RideMateJoinPage() {
  const navigate = useNavigate();
  const { loading, data: profile } = useLoad(useCallback(() => getMyRideProfile(), []));
  useEffect(() => { if (profile?.membership_status) navigate(NEXT, { replace: true }); }, [profile, navigate]);

  async function join({ displayName, details }) {
    const { error } = await registerRideMember({ displayName, details, acceptTerms: true, acceptPrivacy: true });
    if (error && !/duplicate key/i.test(error)) return error;
    spendInvite(); // counts for the member who sent the link, nothing else
    toast.success('You have joined. Send your ID next.');
    navigate(NEXT);
    return '';
  }

  if (loading) return <Skeleton n={1} className="h-96" />;
  return (
    <div className="rm-card mx-auto grid grid-cols-1 max-w-5xl overflow-hidden lg:grid-cols-[1fr_1.4fr]">
      <aside className="on-dark bg-hero p-6 text-white sm:p-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Join RideMate</h1>
        {invitedBy() ? <p className="mt-2 font-semibold text-glow">A member has invited you.</p> : null}
        <p className="mt-2 text-slate-200">One account for finding rides and offering rides. A person checks every member before the first ride.</p>
        <h2 className="mt-8 font-semibold">What happens next</h2>
        <ol className="mt-4 space-y-4">{AFTER.map(([Icon, title, text]) => <li key={title} className="flex gap-3"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-glow" aria-hidden="true" /><span><span className="block font-semibold">{title}</span><span className="text-sm text-slate-300">{text}</span></span></li>)}</ol>
      </aside>
      <div className="p-6 sm:p-8"><RideDetailsForm consents submitLabel="Join RideMate" onSubmit={join} /></div>
    </div>
  );
}
