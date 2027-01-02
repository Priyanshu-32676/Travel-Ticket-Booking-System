import { Link } from 'react-router-dom';
import { Archive, Trash2 } from 'lucide-react';
import PageHero from '../../components/layout/PageHero';
import DeleteAccount from '../../components/account/DeleteAccount';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { BRAND } from '../../config/brand';

const GONE = ['Your name, phone number and e-mail address, and your sign-in', 'Saved passengers, notifications and messages waiting to be sent', 'Passenger names on trips that were never paid for, and special requests on all trips', 'RideMate: photo, identity and vehicle documents, saved places, UPI ID, emergency contacts'];
const KEPT = ['Bookings, payments, receipts, tickets and refunds, with the passenger names of trips that were paid for. Tax and consumer law ask for these records', 'RideMate: your name, phone number and number plate for up to one year after your last ride, in case of an accident or a police request', 'A record that the account was deleted, without your name'];
const list = (items) => <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

// Google Play asks for a page like this that works without the app.
export default function DeleteAccountPage() {
  useDocumentTitle('Delete your account');
  const { user, role, loading } = useAuth();
  const { settings } = useAgencySettings();
  const email = settings?.email?.trim();
  return (
    <div><PageHero compact title={`Delete your ${BRAND} account`} highlight="" intro="You can ask us to delete your account and your personal data, here or in the app under Profile. It costs nothing. We answer within 30 days." />
    <div className="site-page max-w-4xl">
      <section className="card-surface p-6 sm:p-8" aria-labelledby="how">
        <h2 id="how" className="section-heading">Send your request</h2>
        <div className="mt-4">{loading ? <div className="skeleton h-24 rounded-lg" /> : user && role === 'customer' ? <DeleteAccount /> : user ? <p className="text-slate-700">A staff account is closed by a Super Admin.</p> : (
          <>
            <ol className="list-decimal space-y-1.5 pl-5 text-slate-700"><li>Sign in to your account.</li><li>Open this page again, or Profile, and choose &quot;Delete my account&quot;.</li><li>Confirm that it is you.</li></ol>
            <Link to="/login" state={{ from: { pathname: '/delete-account' } }} className="btn-primary mt-5">Sign in</Link>
            <p className="mt-5 text-sm text-slate-700">You cannot sign in? {email ? <>Write to <a href={`mailto:${email}?subject=Delete%20my%20account`} className="font-semibold underline">{email}</a> from the e-mail address of the account.</> : <>Use the <Link to="/contact" className="font-semibold underline">contact page</Link>.</>} We never ask for your password or an OTP.</p>
          </>)}</div>
      </section>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="card-surface p-6 sm:p-8"><span className="v-quick-icon is-sun mb-4"><Trash2 className="h-6 w-6" aria-hidden="true" /></span><h2 className="section-heading">What we delete</h2>{list(GONE)}</section>
        <section className="card-surface p-6 sm:p-8"><span className="v-quick-icon is-sky mb-4"><Archive className="h-6 w-6" aria-hidden="true" /></span><h2 className="section-heading">What we have to keep</h2>{list(KEPT)}</section>
      </div>
      <p className="mt-6 text-sm text-slate-700">An open trip, payment, refund, ride or complaint has to end first. To leave only RideMate or to have only its data deleted, open RideMate, then Account. More in the <Link to="/privacy" className="font-semibold underline">Privacy Policy</Link>.</p>
    </div></div>
  );
}
