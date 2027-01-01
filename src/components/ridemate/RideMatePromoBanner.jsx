import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Bike, Car, CheckCircle2, Compass, Users, X } from 'lucide-react';
import { HERO, HERO_AVIF } from '../../utils/rideHero';
import { BRAND, COMPANY } from '../../config/brand';

const WIDTH = '(min-width: 640px) 560px, 300px';

export default function RideMatePromoBanner() {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section id="ridemate-promo" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="on-dark relative overflow-hidden rounded-2xl bg-hero text-white">
        <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:py-12 lg:pl-14">
          <div className="lg:col-span-6">
            <p className="font-semibold text-slate-300">
              {BRAND} RideMate &middot; {isRideMateEnabled() ? 'Beta' : 'Coming Soon'}
            </p>
            <h2 className="mt-3 text-4xl font-bold leading-[1.05] sm:text-5xl">
              Your journey. <span className="block text-glow">Better together.</span>
            </h2>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-slate-300">
              Find people travelling your way, share empty seats and make everyday journeys more convenient.
            </p>
            <ul className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 text-slate-200 sm:grid-cols-2">
              <li className="flex items-center gap-2.5"><Compass className="h-5 w-5 shrink-0 text-glow" aria-hidden="true" /> Find a Ride</li>
              <li className="flex items-center gap-2.5"><Car className="h-5 w-5 shrink-0 text-glow" aria-hidden="true" /> Offer a Ride</li>
              <li className="flex items-center gap-2.5"><Users className="h-5 w-5 shrink-0 text-glow" aria-hidden="true" /> Community-based travel</li>
              <li className="flex items-center gap-2.5"><Bike className="h-5 w-5 shrink-0 text-glow" aria-hidden="true" /> Two-wheelers &amp; four-wheelers</li>
            </ul>
            <div className="mt-8">
              {isRideMateEnabled() ? (
                <Link to="/ridemate" className="btn-glow">Explore RideMate</Link>
              ) : (
                <button type="button" onClick={() => setModalOpen(true)} className="btn-glow">Learn More</button>
              )}
            </div>
          </div>
          <div className="flex justify-center lg:col-span-6">
            <picture>
              <source type="image/avif" srcSet={HERO_AVIF} sizes={WIDTH} />
              <img
                src={HERO.src}
                srcSet={HERO.srcSet}
                sizes={WIDTH}
                width="1120"
                height="747"
                alt={`${BRAND} RideMate motorcycle and car ride sharing illustration`}
                loading="lazy"
                className="h-auto w-full max-w-[560px]"
              />
            </picture>
          </div>
        </div>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ridemate-modal-title">
          <div className="motion-enter w-full max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-action-700">Under Development</span>
                <h3 id="ridemate-modal-title" className="mt-2 text-lg font-bold text-ink">About {BRAND} RideMate</h3>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              {BRAND} RideMate is an upcoming peer-to-peer ride-sharing service currently under development. It will allow verified community members to share empty seats on two-wheelers and four-wheelers for everyday commutes.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-slate-900">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Verified member &amp; vehicle checks</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Privacy-safe route matching</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Launching soon on {COMPANY}</li>
            </ul>
            <button type="button" onClick={() => setModalOpen(false)} className="mt-5 w-full rounded-xl bg-ink py-2.5 text-sm font-bold text-white">
              Got It
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
