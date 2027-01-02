import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Car, Check, KeyRound, MapPin, Mail, Ticket, TrainFront } from 'lucide-react';
import Landscape from '../look/Landscape';
import logo from '../../assets/logo-small.webp';
import { BRAND } from '../../config/brand';

const Way = ({ from, to }) => <div className="hm-app-way"><span><i className="is-from" />{from}</span><span><i className="is-to" />{to}</span></div>;
const Line = ({ icon: Icon, children, done }) => <p className="hm-app-line"><span className={done ? 'is-done' : ''}><Icon className="h-4 w-4" /></span>{children}</p>;
const Go = ({ children }) => <span className="hm-app-go">{children}</span>;

// The screens below are drawn examples of the real steps. They show no person, no price and no ride, and say "Example".
const FLOWS = {
  ride: {
    label: 'Share a ride', action: 'Find a ride', to: '/customer/ridemate/find',
    steps: [
      { title: 'Search or offer', text: 'Enter your way. Members who go there anyway show up.', screen: <><b>Where to?</b><Way from="Your street" to="Campus gate" /><div className="hm-app-two"><span>Tomorrow, 8:30</span><span>1 seat</span></div><Go>Find a ride</Go></> },
      { title: 'Look, then book', text: 'You see the driver, the vehicle and your share before you book.', screen: <><b>Before you book</b><Line icon={BadgeCheck} done>Driver’s ID checked</Line><Line icon={Car} done>Licence, registration, insurance</Line><Line icon={MapPin}>Meeting point on the map</Line><div className="hm-app-sum"><span>Your share</span><strong>shown here</strong></div><Go>Book this seat</Go></> },
      { title: 'Meet and ride', text: 'Check the number plate. The ride starts when you say your code.', screen: <><b>Your driver is here</b><div className="hm-plate">AP 00 XX 0000</div><Line icon={KeyRound}>Say your start code</Line><div className="hm-code"><span>4</span><span>8</span><span>2</span><span>1</span></div></> },
    ],
  },
  ticket: {
    label: 'Get a ticket', action: 'Request a ticket', to: '/customer/bookings/new',
    steps: [
      { title: 'Send your request', text: 'Train or flight, the route, the date and who travels.', screen: <><b>New request</b><Way from="Vijayawada" to="Delhi" /><div className="hm-app-two"><span>Train</span><span>2 travellers</span></div><Go>Send request</Go></> },
      { title: 'Receive your price', text: 'We check the seats and the fare, and add our service charge.', screen: <><b>Your price is ready</b><div className="hm-app-sum"><span>Ticket fare</span><strong>in full</strong></div><div className="hm-app-sum"><span>Our charge</span><strong>in full</strong></div><div className="hm-app-sum is-total"><span>Total</span><strong>before you pay</strong></div><Go>Accept and pay</Go></> },
      { title: 'Pay if you agree', text: 'Nothing is taken before that. Saying no costs nothing.', screen: <><b>Payment</b><Line icon={Check} done>You accepted the price</Line><Line icon={Check} done>Payment confirmed</Line><Line icon={Ticket}>We book your ticket</Line></> },
      { title: 'Get your ticket', text: 'In My Trips and by e-mail. It depends on free seats.', screen: <><b>Your ticket</b><div className="hm-app-ticket"><TrainFront className="h-7 w-7" /><span>Vijayawada to Delhi</span></div><Line icon={Ticket} done>In My Trips</Line><Line icon={Mail} done>In your e-mail</Line></> },
    ],
  },
};

// Both ways to use the website, step by step. The phone shows the step the visitor points at.
export default function HowItWorks({ rides }) {
  const [flow, setFlow] = useState(rides ? 'ride' : 'ticket');
  const [at, setAt] = useState(0);
  const now = FLOWS[flow];
  return (
    <section id="how-it-works" className="home-part hm-how">
      <div className="hm-how-words">
        <h2 className="display-title">How {BRAND} works</h2>
        {rides ? <div role="group" aria-label="What would you like to do?" className="rm-segments hm-how-switch" style={{ '--n': 2, '--at': flow === 'ride' ? 0 : 1 }}>{Object.entries(FLOWS).map(([id, f]) => <button key={id} type="button" aria-pressed={flow === id} onClick={() => { setFlow(id); setAt(0); }}>{f.label}</button>)}</div> : null}
        <ol key={flow} className="hm-how-steps">
          {now.steps.map((s, i) => (
            <li key={s.title}><button type="button" aria-pressed={at === i} onClick={() => setAt(i)}><span className="hm-how-n" aria-hidden="true">{i + 1}</span><span><span className="hm-how-title">{s.title}</span><span className="hm-how-text">{s.text}</span></span></button></li>
          ))}
        </ol>
        <Link to={now.to} className="btn-primary min-h-[54px] px-8 max-sm:w-full">{now.action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      <div className="hm-stage" aria-hidden="true">
        <div className="hm-phone">
          <div className="hm-phone-top"><img src={logo} alt="" width="26" height="26" />{BRAND}<em>Example</em></div>
          <div key={`${flow}${at}`} className="hm-app">{now.steps[at].screen}</div>
          <Landscape key={flow} type={flow === 'ride' ? 'bike' : 'train'} />
          <div className="hm-phone-dots">{now.steps.map((s, i) => <i key={s.title} className={i === at ? 'is-on' : ''} />)}</div>
        </div>
      </div>
    </section>
  );
}
