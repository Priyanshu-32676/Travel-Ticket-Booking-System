import { Link } from 'react-router-dom';
import { BadgePercent } from 'lucide-react';
import CampaignBanner from '../../components/offers/CampaignBanner';
import OfferCard from '../../components/offers/OfferCard';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { Skeleton, useLoad } from '../../components/ridemate/ui';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getOffers } from '../../services/couponService';

export default function OffersPage({ inside = false }) {
  useDocumentTitle('Offers');
  const { isAuthenticated } = useAuth();
  const { loading, data, error, reload } = useLoad(getOffers);
  const offers = [...(data ?? [])].sort((a, b) => Boolean(a.problem) - Boolean(b.problem));
  return (
    <div className={inside ? '' : 'mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14'}>
      <h1 className={inside ? 'page-title' : 'display-title'}>Offers</h1>
      <p className="mt-2 max-w-2xl text-slate-600">Enter a code after you receive your quotation, or when you pay for a shared ride. You see the new price before you pay.</p>
      <CampaignBanner className="mt-6" />
      <div className="mt-6">
        {loading ? <Skeleton n={3} className="h-40" /> : error ? <ErrorState message={error} onRetry={reload} /> : offers.length ? (
          <div className="grid gap-4">{offers.map((o) => <OfferCard key={o.code} offer={o} />)}</div>
        ) : <EmptyState icon={BadgePercent} title="No offers at the moment" description="New offers appear here as soon as they start. Our service charges are always shown before you pay." />}
      </div>
      {!isAuthenticated && !loading ? <p className="mt-6 text-sm text-slate-600"><Link to="/login" className="font-semibold text-action-700 underline underline-offset-4">Log in</Link> to see which offers are for you.</p> : null}
    </div>
  );
}
