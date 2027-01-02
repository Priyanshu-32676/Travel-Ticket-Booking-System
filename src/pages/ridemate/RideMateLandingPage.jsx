import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CalendarClock, FileCheck2, HardHat, KeyRound, LifeBuoy, PhoneCall, UserRoundCheck } from 'lucide-react';
import Questions from '../../components/common/Questions';
import Landscape from '../../components/look/Landscape';
import Scene, { Hills } from '../../components/look/Scene';
import PopularRoutes from '../../components/ridemate/PopularRoutes';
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
  find: { label: 'Find a ride', to: `${P}/find`, submit: 'Find a ride', text: 'See members who drive your way anyway, and your share before you book.' },
  offer: { label: 'Offer a ride', to: `${P}/offer`, submit: 'Continue', text: 'Share the empty seats of a journey you are making anyway.' },
  request: { label: 'Request a ride', to: `${P}/request`, submit: 'Continue', text: 'No ride yet? Tell drivers where and when you want to go.' },
};
const POOLING = [
  { type: 'motorcycle', photo: 'bike', sky: 'morning', filter: 'motorcycle', title: 'Bike pooling', text: 'One passenger. Both wear a helmet. Good for the daily way to college or work.' },
  { type: 'scooter', photo: 'scooty', sky: 'dusk', filter: 'scooter', title: 'Scooty pooling', text: 'One passenger. Short trips inside the city, also on electric scooters.' },
  { type: 'hatchback', photo: 'car', sky: 'night', filter: 'car', title: 'Car pooling', text: 'Share the free seats of a car, SUV or MUV. Good between cities.' },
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
  { q: 'Who can join?', a: `Anyone who is 18 or older and has a ${BRAND} account with a confirmed email. We confirm your phone number with a call and check one ID.` },
  { q: 'What does it cost?', a: 'A ride can be free. When payment through the website is open, a driver can ask for a share of the fuel cost. It is calculated from the distance, the mileage of the vehicle and the fuel price. You see the highest total and when you pay before you book. A toll is extra and is shared equally by everyone in the vehicle.' },
  { q: 'Is this a taxi service?', a: `No. Drivers are members who are making the journey anyway. They are not employees of ${BRAND}, pay a part of the cost themselves and may not drive for profit.` },
  { q: 'Am I insured during a ride?', a: 'RideMate gives no insurance. The driver is responsible for the insurance of the vehicle, and an insurer may refuse a claim. We show whether the insurer has confirmed the cover to us.' },
  { q: 'Is it safe?', a: 'No ride is free of risk. We check documents by hand, but we cannot promise how a person drives or behaves. Nobody watches rides live. In danger, call 112.' },
  { q: 'Do I need a college ID?', a: 'No. A college ID is only needed for rides that a college limits to its own students.' },
  { q: 'What happens to my documents?', a: 'They are stored privately. Only our reviewers can open them, and each time is recorded.' },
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
      <Scene>
        <div className="v-hero-words">
          <h1 className="v-h1 is-long">Share the Journey. <span className="v-hot-word">Share the Cost.</span></h1>
          <p className="v-hero-text">Share a bike, scooty or car with members who are going your way anyway. The driver pays a part too, and nobody earns from the ride.</p>
          <div className="mt-5 flex flex-wrap gap-3">{joinable ? <Button to={start.to} className="px-7">{start.label}</Button> : null}<Button href="#how-it-works" variant="secondary">How it works</Button></div>
        </div>
      </Scene>

      <section aria-label="Plan a ride" className="v-book-alone">
        <div className="v-panel v-wide min-h-[19rem] !p-4 sm:!p-7 lg:min-h-[16rem]">
          {!flags && joinable ? <Skeleton n={2} className="h-24" /> : open ? (
            <>
              <div role="group" aria-label="What do you want to do?" className="rm-segments mb-4 sm:max-w-md" style={{ '--n': 3, '--at': Object.keys(MODES).indexOf(mode) }}>{Object.entries(MODES).map(([id, m]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setMode(id); setProblem(''); }} className="!px-1 max-sm:!text-[13px]">{m.label}</button>)}</div>
              <p className="mb-3 text-sm text-slate-600">{MODES[mode].text}</p>
              <RideSearchForm value={search} onChange={setSearch} onSubmit={submit} error={problem} submitLabel={MODES[mode].submit} />
              <PopularRoutes routes={routes} search={search} className="mt-5 border-t border-slate-100 pt-4" />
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

      <section aria-labelledby="pooling" className="home-part">
        <h2 id="pooling" className="display-title">Pick the ride that fits</h2>
        <ul className="v-pools">
          {POOLING.map((v) => {
            const body = <><Landscape type={v.photo} sky={v.sky} /><span className="v-window-words"><span className="v-window-title">{v.title}</span><span className="block text-slate-600">{v.text}</span>{open ? <span className="v-more mt-auto pt-3">Find a ride<ArrowRight className="h-4 w-4" aria-hidden="true" /></span> : null}</span></>;
            return <li key={v.type}>{open ? <Link to={`${P}/find`} state={{ ...search, vehicle: v.filter }} className="v-window">{body}</Link> : <div className="v-window">{body}</div>}</li>;
          })}
        </ul>
      </section>

      <section id="how-it-works" className="home-part">
        <h2 className="display-title">How it works</h2>
        <ol className="v-four is-three">{HOW.map(([title, text], i) => <li key={title}><span aria-hidden="true" className="v-step-n">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      <section id="safety" className="home-part">
        <div className="v-night on-dark p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4"><h2 className="display-title max-w-2xl !text-white">What we check, and how you stay safer</h2>{joinable ? <Link to={`${P}/safety`} className="btn-ghost-dark">Safety Centre</Link> : null}</div>
          <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{SAFETY.map(([Icon, title, text]) => <li key={title} className="flex gap-4"><span className="v-night-icon"><Icon className="h-5 w-5" aria-hidden="true" /></span><span><span className="block text-[17px] font-bold text-white">{title}</span><span className="mt-0.5 block text-slate-300">{text}</span></span></li>)}</ul>
        </div>
      </section>

      <section className="home-part !pt-4"><RideLimits fold /></section>

      <section id="questions" className="home-part v-faq pb-16">
        <h2 className="display-title">Questions</h2>
        <Questions items={FAQS} />
      </section>

      <footer className="v-foot on-dark badge-room"><Hills />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 relative text-sm text-slate-300 sm:px-6"><p>&copy; {new Date().getFullYear()} {COMPANY}</p><nav aria-label="Legal" className="flex flex-wrap gap-x-5"><Link to="/ridemate/policies" className="inline-flex min-h-[40px] items-center font-semibold hover:text-white">RideMate policies</Link><Link to="/terms" className="inline-flex min-h-[40px] items-center hover:text-white">Terms</Link><Link to="/privacy" className="inline-flex min-h-[40px] items-center hover:text-white">Privacy</Link><Link to="/contact" className="inline-flex min-h-[40px] items-center hover:text-white">Contact</Link></nav></div>
      </footer>
    </>
  );
}
