import { Link } from 'react-router-dom';
import { BadgePercent } from 'lucide-react';
import CampaignBanner from '../../components/offers/CampaignBanner';
import OfferCard from '../../components/offers/OfferCard';
import PageHero from '../../components/layout/PageHero';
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
  const text = 'Enter a code after you receive your quotation, or when you pay for a shared ride. You see the new price before you pay.';
  return (
    <div>
      {inside ? <div className="v-page-top"><div><h1 className="page-title">Offers</h1><p className="v-page-text">{text}</p></div></div> : <PageHero compact title="Offers" highlight="" intro={text} />}
      <div className={inside ? '' : 'site-page is-lifted'}>
      <CampaignBanner className="mb-6" />
      <div>
        {loading ? <Skeleton n={3} className="h-40" /> : error ? <ErrorState message={error} onRetry={reload} /> : offers.length ? (
          <div className="v-coupons">{offers.map((o) => <OfferCard key={o.code} offer={o} />)}</div>
        ) : <EmptyState icon={BadgePercent} title="No offers at the moment" description="New offers appear here as soon as they start. Our service charges are always shown before you pay." />}
      </div>
      {!isAuthenticated && !loading ? <p className="mt-6 text-sm text-slate-600"><Link to="/login" className="font-semibold text-action-700 underline underline-offset-4">Log in</Link> to see which offers are for you.</p> : null}
      </div>
    </div>
  );
}
