import { useContext } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { BadgePercent, Bell, Car, ChevronRight, FileText, HeartPulse, History, LifeBuoy, LogOut, MapPin, ReceiptIndianRupee, RotateCcw, ShieldCheck, Ticket, Trash2, SunMoon, Users, Wallet } from 'lucide-react';
import ThemeSwitch from '../../components/common/ThemeSwitch';
import { Face } from '../../components/layout/AppHeader';
import { Group, Row } from '../../components/ridemate/Group';
import { Badge, useLoad } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getMyProfile } from '../../services/profileService';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { getMyRideVerification } from '../../services/rideMemberService';

const C = '/customer', R = '/customer/ridemate';
const load = async () => {
  const quiet = (p) => p.catch(() => ({}));
  const [profile, member] = await Promise.all([quiet(getMyProfile()), isRideMateEnabled() ? quiet(getMyRideVerification()) : {}]);
  return { data: { profile: profile.data, member: member.data } };
};
const STATUS = { suspended: ['red', 'Suspended'], deactivated: ['grey', 'Closed'] };

// Everything about the person and their money in one list, for tickets and shared rides.
export default function AccountPage() {
  useDocumentTitle('Account');
  const { hash } = useLocation();
  const user = useContext(AuthContext)?.user;
  const { signOut } = useAuth();
  const { data } = useLoad(load);
  if (hash === '#passengers' || hash === '#delete') return <Navigate to={`${C}/profile/edit${hash}`} replace />; // older links
  const name = data?.profile?.fullName || user?.user_metadata?.full_name || '';
  const joined = data?.member?.profile?.membership_status;
  const [tone, label] = data?.member?.badges?.member ? ['green', 'Verified'] : STATUS[joined] ?? ['amber', 'Not finished'];
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="page-title">Account</h1>
      <Link to={`${C}/profile/edit`} className="press mb-6 flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card md:mt-5">
        <Face name={name} className="h-14 w-14 text-xl" />
        <span className="min-w-0 flex-1"><span className="block truncate text-lg font-extrabold tracking-tight text-ink">{name || 'Add your name'}</span><span className="block truncate text-sm text-slate-600">{data?.profile?.phone || user?.email}</span><span className="mt-0.5 block text-sm font-bold text-action-700">Edit personal details</span></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
      </Link>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <Group title="Tickets and money">
            <Row icon={Ticket} label="My tickets" to={`${C}/tickets`} />
            <Row icon={ReceiptIndianRupee} label="Payments and receipts" to={`${C}/payments`} />
            <Row icon={RotateCcw} label="Refunds" to={`${C}/refunds`} />
            <Row icon={History} label="Travel history" to={`${C}/history`} />
            <Row icon={BadgePercent} label="Offers" to={`${C}/offers`} />
          </Group>
          <Group title="Preferences">
            <Row icon={Users} label="Saved passengers" to={`${C}/profile/edit#passengers`} />
            <Row icon={Bell} label="Notifications" to={`${C}/notifications`} />
            <div className="flex min-h-[64px] items-center gap-3 px-4 py-2"><SunMoon className="h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" /><span className="flex-1 font-semibold text-ink">Theme</span><ThemeSwitch names className="w-[230px] max-[359px]:w-[150px]" /></div>
          </Group>
        </div>
        <div className="space-y-6">
          {isRideMateEnabled() ? (
            <Group title="RideMate">
              {data && !joined ? <Row icon={Car} label="Join RideMate" hint="Share rides with verified members" to={`${R}/join`} /> : (
                <>
                  <Row icon={ShieldCheck} label="Verification" hint={data ? <Badge tone={tone}>{label}</Badge> : ' '} to={`${R}/verification`} />
                  <Row icon={Car} label="My vehicles" to={`${R}/vehicles`} />
                  <Row icon={Wallet} label="Ride payments" to={`${R}/payments`} />
                  <Row icon={MapPin} label="RideMate profile" hint="Reviews, saved places and routes" to={`${R}/account`} />
                  <Row icon={HeartPulse} label="Safety Centre" hint="Emergency contacts and reports" to={`${R}/safety`} />
                </>
              )}
            </Group>
          ) : null}
          <Group title="Help">
            <Row icon={LifeBuoy} label="Contact us" to="/contact" />
            <Row icon={FileText} label="Terms and privacy" to="/terms" />
            <Row icon={LogOut} label="Log out" onClick={() => signOut()} />
            <Row icon={Trash2} danger label="Delete my account" to={`${C}/profile/edit#delete`} />
          </Group>
        </div>
      </div>
    </div>
  );
}
