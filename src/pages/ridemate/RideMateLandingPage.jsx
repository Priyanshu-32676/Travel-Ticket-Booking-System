import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Calendar, ChevronDown, Search, ShieldCheck, Users, GraduationCap } from 'lucide-react';
import RideMateNavbar from '../../components/ridemate/RideMateNavbar';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import { getRideFlags } from '../../services/rideBookingService';
import ridemateHero from '../../assets/ridemate-hero.webp';

const FAQS = [
  { q: 'Who can join YatraSetu RideMate?', a: 'Any verified adult (18+) with a confirmed email and mobile number can join. Vehicle owners also complete Driving Licence, RC, and Insurance verification.' },
  { q: 'Is college verification mandatory?', a: 'No. College verification is optional and only required if you want to offer or join college-restricted rides.' },
  { q: 'Are fares or commissions charged?', a: 'No. RideMate is launching as a free peer-to-peer matching community with zero fares or commissions.' },
  { q: 'What safety rules apply to two-wheelers?', a: 'Two-wheelers support a maximum of 1 passenger, and compliant helmets are mandatory for both rider and passenger.' },
];

export default function RideMateLandingPage() {
  const [tab, setTab] = useState('find');
  const [fromLoc, setFromLoc] = useState(null);
  const [toLoc, setToLoc] = useState(null);
  const [travelDate, setTravelDate] = useState('');
  const [seats, setSeats] = useState(1);
  const [searchError, setSearchError] = useState('');
  const [comingSoonMsg, setComingSoonMsg] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  const [paused, setPaused] = useState(false);
  useEffect(() => { getRideFlags().then((f) => setPaused(f?.public_rides_enabled === false)).catch(() => {}); }, []);

  function handleSwap() {
    setFromLoc(toLoc);
    setToLoc(fromLoc);
    setSearchError('');
  }

  const navigate = useNavigate();

  function handleSearch(e) {
    e.preventDefault();
    setSearchError('');
    if (fromLoc && toLoc && (fromLoc.placeId && fromLoc.placeId === toLoc.placeId || fromLoc.formattedAddress === toLoc.formattedAddress)) {
      setSearchError('Pickup and destination cannot be identical.');
      setComingSoonMsg(false);
      return;
    }
    const target = tab === 'offer'
      ? '/customer/ridemate/offer'
      : tab === 'request'
        ? '/customer/ridemate/request'
        : '/customer/ridemate/find';
    navigate(target, {
      state: {
        pickup: fromLoc,
        destination: toLoc,
        journeyDate: travelDate,
        requiredSeats: seats,
      },
    });
  }

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#101828]">
      <RideMateNavbar />
      {import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === 'true' && <p className="bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">Registration is open. Applications will stay pending until verification starts. Ride posting and matching are paused.</p>}
      {paused ? <p role="status" className="bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">Registration is open. Rides are not open yet: they will start after our safety and legal checks.</p> : null}
      {import.meta.env.VITE_RIDEMATE_PUBLIC_ONLY === "true" && <p className="bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">RideMate preview · Registration, ride matching and posting are currently unavailable.</p>}

      {/* Cinematic Hero */}
      <section className="bg-ink pb-24 pt-8 text-white sm:pb-28 sm:pt-12">
        <div className="mx-auto grid max-w-[1280px] items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <span className="inline-block rounded-full border border-white/15 bg-ink-soft px-3.5 py-1 text-xs font-semibold tracking-wide text-glow">
              YatraSetu RideMate
            </span>
            <h1 className="mt-4 text-[38px] font-bold leading-[1.08] tracking-tight sm:text-[64px]">
              Your journey.
              <br />
              <span className="text-glow">Better together.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Find people heading your way, share empty seats and turn everyday travel into a better journey.
            </p>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <Link
                to="/customer/ridemate/join"
                className="rounded-2xl bg-action-700 px-7 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-action-800"
              >
                Get Started
              </Link>
              <a
                href="#how-it-works"
                className="rounded-2xl border border-white/25 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                How It Works
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <img
              src={ridemateHero}
              alt="YatraSetu RideMate shared motorcycle and car journey"
              className="mx-auto h-auto w-full max-w-[560px] object-contain drop-shadow-2xl"
            />
          </div>
        </div>
      </section>

      {/* Floating Search Panel */}
      <section id="search-panel" className="mx-auto -mt-20 max-w-[1280px] px-4 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-7">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
            {[
              { id: 'find', label: 'Find a Ride' },
              { id: 'offer', label: 'Offer a Ride' },
              { id: 'request', label: 'Request a Ride' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => { setTab(t.id); setComingSoonMsg(false); }}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  tab === t.id ? 'bg-ink text-white' : 'text-[#667085] hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === "true" ? (
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <p>{tab === "find" ? "Ride search" : tab === "offer" ? "Ride publishing" : "Ride requests"} will open after verification begins.</p>
              <Link to="/customer/ridemate/join" className="rounded-xl bg-ink px-5 py-3 font-semibold text-white">Join RideMate</Link>
              <Link to="/customer/ridemate/verification" className="underline">Check application</Link>
            </div>
          ) : (
          <form onSubmit={handleSearch} className="mt-5 grid gap-3 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <RideLocationSelector
                value={fromLoc}
                onChange={setFromLoc}
                placeholder="From (city, campus, station)"
                ariaLabel="From location"
                iconColor="#FF6B2C"
              />
            </div>

            <div className="flex items-start justify-center pt-1 lg:col-span-1">
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap locations"
                className="rounded-xl border border-slate-300 p-3 text-[#667085] transition hover:bg-slate-100"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            <div className="lg:col-span-3">
              <RideLocationSelector
                value={toLoc}
                onChange={setToLoc}
                placeholder="To (city, station, landmark)"
                ariaLabel="To location"
                iconColor="#12B76A"
              />
            </div>

            <div className="relative lg:col-span-2">
              <Calendar className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#667085]" aria-hidden="true" />
              <input
                type="date"
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                aria-label="Travel date"
                className="w-full rounded-xl border border-slate-300 py-3 pl-9 pr-3 text-sm focus:border-ink focus:outline-none"
              />
            </div>

            <div className="lg:col-span-1">
              <select
                value={seats}
                onChange={(e) => setSeats(Number(e.target.value))}
                aria-label="Seats"
                className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm focus:border-ink focus:outline-none"
              >
                {[1, 2, 3, 4].map((s) => <option key={s} value={s}>{s} Seat{s > 1 ? 's' : ''}</option>)}
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-action-700 py-3 text-sm font-bold text-white transition hover:bg-action-800"
              >
                <Search className="h-4 w-4" aria-hidden="true" /> Search
              </button>
            </div>
          </form>)}

          {searchError ? (
            <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {searchError}
            </div>
          ) : null}

          {fromLoc?.latitude && toLoc?.latitude ? (
            <div className="mt-4">
              <RideRouteMap pickup={fromLoc} destination={toLoc} />
            </div>
          ) : null}

          {comingSoonMsg ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span>Ride matching and publishing are coming soon. Complete your verification now so you are ready at launch.</span>
              <Link to="/customer/ridemate/join" className="font-bold text-ink underline">Complete Onboarding</Link>
            </div>
          ) : null}
        </div>
      </section>

      {/* Supported Vehicles */}
      <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
        <h2 className="text-center text-3xl font-bold text-[#101828]">Your ride, your choice.</h2>
        <p className="mx-auto mt-2 max-w-xl text-center text-sm text-[#667085]">
          Whether you commute on two wheels or travel by car, RideMate adapts to your vehicle.
        </p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            { type: 'motorcycle', title: 'Motorcycle', desc: 'Share a seat for everyday journeys.' },
            { type: 'scooter', title: 'Scooter', desc: 'Convenient short-distance travel.' },
            { type: 'car', title: 'Car & SUV', desc: 'Share available seats with multiple travellers.' },
          ].map((v) => (
            <div key={v.type} className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm transition hover:shadow-md">
              <VehicleCardArtwork type={v.type} />
              <h3 className="mt-4 text-lg font-bold text-[#101828]">{v.title}</h3>
              <p className="mt-1.5 text-sm text-[#667085]">{v.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white py-16">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
          <h2 className="text-center text-3xl font-bold text-[#101828]">Three steps to a shared journey.</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { step: '01', title: 'Find or offer a ride', desc: 'Choose your route, date, and available seats.' },
              { step: '02', title: 'Connect and confirm', desc: 'Review verified profiles and confirm your seat.' },
              { step: '03', title: 'Meet and travel together', desc: 'Verify pickup and enjoy a safer shared trip.' },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl border border-slate-200 bg-[#F7F9FC] p-6">
                <span className="inline-block rounded-lg bg-ink px-3 py-1 text-xs font-bold text-glow">{item.step}</span>
                <h3 className="mt-4 text-lg font-bold text-[#101828]">{item.title}</h3>
                <p className="mt-1.5 text-sm text-[#667085]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Safety & College */}
      <section id="safety" className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
            <ShieldCheck className="h-9 w-9 text-[#12B76A]" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-bold text-[#101828]">Your safety comes first.</h2>
            <ul className="mt-4 space-y-2 text-sm text-[#667085]">
              <li>&bull; Identity &amp; adult (18+) verification</li>
              <li>&bull; Vehicle RC, Driving Licence &amp; Insurance review</li>
              <li>&bull; Mandatory helmet &amp; seat belt rules</li>
              <li>&bull; Private document storage with 60s signed URLs</li>
            </ul>
            <Link to="/customer/ridemate/verification" className="mt-6 inline-block rounded-xl bg-ink px-5 py-2.5 text-sm font-bold text-white hover:bg-ink-soft">
              Explore Verification
            </Link>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
            <GraduationCap className="h-9 w-9 text-action-700" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-bold text-[#101828]">Your campus. Your community.</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#667085]">
              Optional college verification lets students connect with verified peers from their institution. General public users are welcome without college verification.
            </p>
            <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-[#12B76A]">
              <Users className="h-4 w-4" aria-hidden="true" /> Open to both students and the general public
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h2 className="text-center text-2xl font-bold text-[#101828]">Frequently Asked Questions</h2>
        <div className="mt-6 space-y-3">
          {FAQS.map((f, idx) => (
            <div key={f.q} className="rounded-2xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-[#101828]"
              >
                {f.q}
                <ChevronDown className={`h-4 w-4 transition ${openFaq === idx ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === idx ? <p className="px-5 pb-4 text-sm text-[#667085]">{f.a}</p> : null}
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-[1280px] px-4 pb-16 sm:px-6">
        <div className="rounded-3xl bg-ink px-6 py-12 text-center text-white">
          <h2 className="text-2xl font-bold sm:text-3xl">Every empty seat is an opportunity.</h2>
          <Link to="/customer/ridemate/join" className="mt-6 inline-block rounded-2xl bg-action-700 px-7 py-3.5 text-sm font-bold text-white hover:bg-action-800">
            Join RideMate
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-[#667085]">
        &copy; {new Date().getFullYear()} YatraSetu Travels &bull; yatrasetutravels30@gmail.com &bull; +91 9142762401
      </footer>
    </div>
  );
}
