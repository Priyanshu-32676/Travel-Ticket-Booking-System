import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Bike, Car, CheckCircle2, Compass, Users, X } from 'lucide-react';
import ridemateHero from '../../assets/ridemate-hero.png';

export default function RideMatePromoBanner() {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section id="ridemate-promo" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="overflow-hidden rounded-3xl bg-[#0B1739] p-6 text-white shadow-xl sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#142650] px-3 py-1 text-xs font-bold text-[#F97316]">
              YatraSetu RideMate &bull; {isRideMateEnabled() ? 'Beta' : 'Coming Soon'}
            </span>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Your journey. <span className="text-[#F97316]">Better together.</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Find people travelling your way, share empty seats and make everyday journeys more convenient.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs font-semibold text-slate-200">
              <div className="flex items-center gap-2"><Compass className="h-4 w-4 text-[#F97316]" /> Find a Ride</div>
              <div className="flex items-center gap-2"><Car className="h-4 w-4 text-[#F97316]" /> Offer a Ride</div>
              <div className="flex items-center gap-2"><Users className="h-4 w-4 text-[#F97316]" /> Community-based travel</div>
              <div className="flex items-center gap-2"><Bike className="h-4 w-4 text-[#F97316]" /> Two-wheelers &amp; four-wheelers</div>
            </div>
            <div className="pt-2">
              {isRideMateEnabled() ? (
                <Link to="/ridemate" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#FF914F] px-5 py-2.5 text-sm font-bold text-[#0B1739] hover:bg-orange-300">
                  Explore RideMate
                </Link>
              ) : <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#C2410C]"
              >
                Learn More
              </button>}
            </div>
          </div>

          <div className="flex justify-center lg:col-span-6">
            <img
              src={ridemateHero}
              alt="YatraSetu RideMate motorcycle and car ride sharing illustration"
              loading="lazy"
              className="max-h-72 w-auto rounded-2xl object-contain"
            />
          </div>
        </div>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ridemate-modal-title">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-[#0F172A] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-[#C2410C]">Under Development</span>
                <h3 id="ridemate-modal-title" className="mt-2 text-lg font-extrabold text-[#0B1739]">About YatraSetu RideMate</h3>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#475569]">
              YatraSetu RideMate is an upcoming peer-to-peer ride-sharing service currently under development. It will allow verified community members to share empty seats on two-wheelers and four-wheelers for everyday commutes.
            </p>
            <ul className="mt-4 space-y-2 text-xs text-[#0F172A]">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#059669]" /> Verified member &amp; vehicle checks</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#059669]" /> Privacy-safe route matching</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#059669]" /> Launching soon on YatraSetu Travels</li>
            </ul>
            <button type="button" onClick={() => setModalOpen(false)} className="mt-5 w-full rounded-xl bg-[#0B1739] py-2.5 text-sm font-bold text-white">
              Got It
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
