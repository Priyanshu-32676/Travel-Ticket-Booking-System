import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CalendarClock, ChevronDown, FileCheck2, HardHat, KeyRound, LifeBuoy, PhoneCall, UserRoundCheck } from 'lucide-react';
import { HERO, HERO_AVIF, HERO_SIZES } from '../../utils/rideHero';
import Vehicle from '../../components/art/Vehicles';
import RideLimits from '../../components/ridemate/RideLimits';
import RideSearchForm, { searchProblem } from '../../components/ridemate/RideSearchForm';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Skeleton } from '../../components/ridemate/ui';
import { useAuth } from '../../hooks/useAuth';
import { getPopularRideRoutes } from '../../services/rideService';
import { startingSearch } from '../../utils/rideSearch';
import { BRAND, COMPANY } from '../../config/brand';

const P = '/customer/ridemate';
const MODES = {
  find: { label: 'Find a ride', to: `${P}/find`, submit: 'Search', text: 'See members who are already driving your way.' },
  offer: { label: 'Offer a ride', to: `${P}/offer`, submit: 'Continue', text: 'Share the empty seats of a journey you are making anyway.' },
  request: { label: 'Request a ride', to: `${P}/request`, submit: 'Continue', text: 'No ride yet? Tell drivers where and when you want to go.' },
};
const ART = { motorcycle: 'bike', scooter: 'scooty', hatchback: 'car' };
const POOLING = [
  { type: 'motorcycle', filter: 'motorcycle', title: 'Bike pooling', text: 'One passenger. Both wear a helmet. Good for the daily way to college or work.' },
  { type: 'scooter', filter: 'scooter', title: 'Scooty pooling', text: 'One passenger. Short trips inside the city, also on electric scooters.' },
  { type: 'hatchback', filter: 'car', title: 'Car pooling', text: 'Share the free seats of a car, SUV or MUV. Good between cities.' },
];
const HOW = [
  ['Join and get verified', 'Upload one government ID. Drivers also add their licence, registration certificate and insurance.'], ['Find, offer or request', 'Choose your route, day and seats. Book a seat, or let a driver invite you.'],
  ['Meet and ride', 'Check the number plate, give the driver your 6-digit start code and share the trip with someone you trust.'],
];
const SAFETY = [
  [UserRoundCheck, 'Every member is 18 or older', 'A person in our team looks at each ID.'], [FileCheck2, 'We read the driver’s papers', 'Licence, registration certificate and insurance document, checked by a person. An expired paper stops new rides.'],
  [KeyRound, 'A start code for each ride', 'The ride starts only when you say your code at the vehicle.'], [PhoneCall, 'Your number stays private', 'You talk in the app. Others see your first name, rating and finished rides.'],
  [HardHat, 'Helmet and seat belt', 'A condition for every ride.'], [LifeBuoy, 'Report and block', 'In danger, call 112 first. Our team reads every report.'],
];
const FAQS = [
  ['Who can join?', `Anyone who is 18 or older and has a ${BRAND} account with a confirmed email. We confirm your phone number with a call and check one ID.`],
  ['What does it cost?', 'A ride can be free. When payment through the website is open, a driver can ask for a share of the fuel cost. It is calculated from the distance, the mileage of the vehicle and the fuel price. You see the highest total and when you pay before you book. A toll is extra and is shared equally by everyone in the vehicle.'],
  ['Is this a taxi service?', `No. Drivers are members who are making the journey anyway. They are not employees of ${BRAND}, pay a part of the cost themselves and may not drive for profit.`],
  ['Am I insured during a ride?', 'RideMate gives no insurance. The driver is responsible for the insurance of the vehicle, and an insurer may refuse a claim. We show whether the insurer has confirmed the cover to us.'],
  ['Is it safe?', 'No ride is free of risk. We check documents by hand, but we cannot promise how a person drives or behaves. Nobody watches rides live. In danger, call 112.'],
  ['Do I need a college ID?', 'No. A college ID is only needed for rides that a college limits to its own students.'],
  ['What happens to my documents?', 'They are stored privately. Only our reviewers can open them, and each time is recorded.'],
];

export default function RideMateLandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { flags } = useRide();
  const [mode, setMode] = useState('find');
  const [search, setSearch] = useState(() => startingSearch());
  const [problem, setProblem] = useState('');
  const [routes, setRoutes] = useState([]);
  const open = Boolean(flags?.public_rides_enabled) && import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY !== 'true' && import.meta.env.VITE_RIDEMATE_PUBLIC_ONLY !== 'true';
  const joinable = import.meta.env.VITE_RIDEMATE_PUBLIC_ONLY !== 'true';
  useEffect(() => { if (!open) return undefined; let live = true; getPopularRideRoutes().then((r) => { if (live) setRoutes(r); }).catch(() => {}); return () => { live = false; }; }, [open]);

  function submit() {
    const wrong = searchProblem(search);
    setProblem(wrong);
    if (!wrong) navigate(MODES[mode].to, { state: search });
  }
  const start = isAuthenticated ? { to: P, label: 'Open RideMate' } : { to: `${P}/join`, label: 'Join RideMate' };
  return (
    <>
      <section className="on-dark overflow-hidden bg-ink pb-24 pt-6 text-white sm:pb-32 sm:pt-12">
        <div className="mx-auto grid grid-cols-1 max-w-6xl items-center gap-2 px-4 sm:gap-6 sm:px-6 lg:grid-cols-2">
          <div>
            <h1 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[54px]">Share the Journey. <span className="block text-glow">Share the Cost.</span></h1>
            <p className="mt-2.5 max-w-lg text-[15px] leading-relaxed text-slate-200 sm:mt-4 sm:text-lg">Share a bike, scooty or car with members who are going your way anyway. The driver pays a part too, and nobody earns from the ride.</p>
            <div className="mt-4 flex flex-wrap gap-3 sm:mt-6">{joinable ? <Button to={start.to}>{start.label}</Button> : null}<Button href="#how-it-works" variant="quiet" className="!px-5 !text-white ring-1 ring-inset ring-white/30 hover:!bg-white/10">How it works</Button></div>
          </div>
          <picture className="block"><source type="image/avif" srcSet={HERO_AVIF} sizes={HERO_SIZES} /><img {...HERO} width="1120" height="747" alt="A motorcycle and a car on a shared journey" {...{ fetchpriority: 'high' }} className="mx-auto h-auto w-full max-w-[250px] sm:max-w-[400px] lg:max-w-[520px]" /></picture>
        </div>
      </section>

      <section aria-label="Plan a ride" className="relative mx-auto -mt-20 max-w-6xl px-4 sm:px-6">
        <div className="rm-card min-h-[19rem] p-5 shadow-lift sm:p-7 lg:min-h-[16rem]">
          {!flags && joinable ? <Skeleton n={2} className="h-24" /> : open ? (
            <>
              <div role="group" aria-label="What do you want to do?" className="rm-scroll -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 py-0.5">{Object.entries(MODES).map(([id, m]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setMode(id); setProblem(''); }} className="rm-chip shrink-0 grow justify-center max-sm:px-2 sm:grow-0">{m.label}</button>)}</div>
              <p className="mb-3 text-sm text-slate-600">{MODES[mode].text}</p>
              <RideSearchForm value={search} onChange={setSearch} onSubmit={submit} error={problem} submitLabel={MODES[mode].submit} />
              {routes.length ? (
                <div className="mt-5 border-t border-slate-100 pt-4"><h2 className="text-sm font-semibold text-slate-600">Often driven in the last 90 days</h2>
                  <ul className="mt-2 flex flex-wrap gap-2">{routes.map((r) => <li key={`${r.pickup_name}${r.destination_name}`}><button type="button" className="rm-chip" onClick={() => navigate(`${P}/find`, { state: { ...search, pickup: { displayName: r.pickup_name, latitude: r.pickup_lat, longitude: r.pickup_lon }, destination: { displayName: r.destination_name, latitude: r.dest_lat, longitude: r.dest_lon } } })}>{r.pickup_name} to {r.destination_name}</button></li>)}</ul>
                </div>
              ) : null}
            </>
          ) : (
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_auto]">
              <div className="flex gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink text-white"><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
                <div>
                  <h2 className="font-display text-xl font-semibold text-ink">{joinable ? 'Registration is open. Rides start later.' : 'RideMate opens later'}</h2>
                  <p className="mt-1 max-w-2xl text-slate-700">We open each state only after its safety and legal checks. {joinable ? 'Members who are verified by then can ride from the first day.' : ''}</p>
                  <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm text-slate-700 sm:grid-cols-2">{['Find a ride on your route', 'Offer the empty seats of your trip', 'Request a ride when none fits', 'Bikes, scooties and cars'].map((t) => <li key={t} className="flex gap-2"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{t}</li>)}</ul>
                </div>
              </div>
              {joinable ? <div className="flex flex-col gap-3 sm:flex-row lg:flex-col"><Button to={start.to} className="max-sm:w-full">{start.label}</Button><Button to={`${P}/verification`} variant="secondary" className="max-sm:w-full">Check my verification</Button></div> : null}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="pooling" className="mx-auto max-w-6xl px-4 pt-10 sm:pt-16 sm:px-6">
        <h2 id="pooling" className="display-title">Pick the ride that fits</h2>
        <ul className="mt-4 grid grid-cols-1 gap-3 md:mt-6 md:grid-cols-3 md:gap-4">
          {POOLING.map((v) => {
            const body = <><Vehicle type={ART[v.type]} className="h-auto max-h-20 w-20 shrink-0 md:h-20 md:w-auto" /><span><span className="flex items-center md:mt-4 gap-1.5 font-display text-lg font-semibold text-ink">{v.title}{open ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}</span><span className="mt-1 block text-sm text-slate-700">{v.text}</span></span></>;
            return <li key={v.type}>{open ? <Link to={`${P}/find`} state={{ ...search, vehicle: v.filter }} className="rm-card rm-card-link h-full p-4 max-md:!flex max-md:items-center max-md:gap-4 md:p-5">{body}</Link> : <div className="rm-card h-full p-4 max-md:flex max-md:items-center max-md:gap-4 md:p-5">{body}</div>}</li>;
          })}
        </ul>
      </section>

      <section id="how-it-works" className="scroll-mt-20 px-4 pt-10 sm:pt-16 sm:px-6">
        <div className="mx-auto max-w-6xl rounded-3xl bg-white p-5 ring-1 ring-inset ring-slate-200 sm:p-10">
          <h2 className="display-title">How it works</h2>
          <ol className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-8">{HOW.map(([title, text], i) => <li key={title} className="max-md:grid max-md:grid-cols-[44px_1fr]"><span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-bold text-white max-md:row-span-2">{i + 1}</span><h3 className="font-bold text-ink md:mt-3">{title}</h3><p className="mt-1 text-sm max-md:col-start-2 leading-relaxed text-slate-700">{text}</p></li>)}</ol>
        </div>
      </section>

      <section id="safety" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-10 sm:pt-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><h2 className="display-title">What we check, and how you stay safer</h2>{joinable ? <Link to={`${P}/safety`} className="rm-link">Safety Centre</Link> : null}</div>
        <ul className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">{SAFETY.map(([Icon, title, text]) => <li key={title} className="flex gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800"><Icon className="h-5 w-5" aria-hidden="true" /></span><span><span className="block font-semibold text-ink">{title}</span><span className="text-sm text-slate-700">{text}</span></span></li>)}</ul>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-10 sm:pt-16 sm:px-6"><RideLimits fold /></section>

      <section id="questions" className="mx-auto max-w-3xl scroll-mt-20 px-4 pt-10 sm:pt-16 sm:px-6">
        <h2 className="display-title">Questions</h2>
        <div className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
          {FAQS.map(([q, a]) => <details key={q} className="group"><summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold text-ink [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" /></summary><p className="pb-4 text-slate-700">{a}</p></details>)}
        </div>
      </section>

      <footer className="badge-room mt-16 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-slate-600 sm:px-6"><p>&copy; {new Date().getFullYear()} {COMPANY}</p><nav aria-label="Legal" className="flex flex-wrap gap-x-5"><Link to="/ridemate/policies" className="inline-flex min-h-[40px] items-center font-semibold hover:text-ink">RideMate policies</Link><Link to="/terms" className="inline-flex min-h-[40px] items-center hover:text-ink">Terms</Link><Link to="/privacy" className="inline-flex min-h-[40px] items-center hover:text-ink">Privacy</Link><Link to="/contact" className="inline-flex min-h-[40px] items-center hover:text-ink">Contact</Link></nav></div>
      </footer>
    </>
  );
}
