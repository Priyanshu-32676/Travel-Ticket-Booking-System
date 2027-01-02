import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, FileCheck2, KeyRound, PhoneCall, Share2 } from 'lucide-react';

// What exists today, and where it ends. Nothing here promises safety.
const SAFE = [
  [FileCheck2, 'Documents checked by a person', 'The ID of each member. Licence, registration and insurance of each driver.'],
  [PhoneCall, 'Your number stays private', 'You talk in the app.'],
  [KeyRound, 'A start code for each ride', 'It starts only when you say it at the vehicle.'],
  [Share2, 'Your trip on a link', 'Family can follow it while the ride runs.'],
];
export default function SafeRides() {
  return (
    <section className="hm-safe on-dark" aria-labelledby="safe">
      <div className="hm-safe-in">
        <div className="hm-safe-words">
          <h2 id="safe" className="display-title">Know who you ride with.</h2>
          <ul>{SAFE.map(([Icon, title, text]) => <li key={title}><Icon className="h-6 w-6" aria-hidden="true" /><div><h3>{title}</h3><p>{text}</p></div></li>)}</ul>
          <p className="hm-safe-note">Checks lower the risk, they do not remove it. In danger, call 112.</p>
          <Link to="/ridemate" className="hm-link">More about RideMate<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </div>
        <div className="hm-safe-art" aria-hidden="true">
          <span className="hm-safe-glow" />
          <div className="hm-proof is-papers"><span>1. The documents</span>{['Identity', 'Driving licence', 'Registration and insurance'].map((p) => <p key={p}>{p}<BadgeCheck className="h-5 w-5" /></p>)}</div>
          <div className="hm-proof is-plate"><span>2. The number plate</span><div className="hm-plate">AP 00 XX 0000</div></div>
          <div className="hm-proof is-code"><span>3. Your start code</span><div className="hm-code"><span>4</span><span>8</span><span>2</span><span>1</span></div></div>
        </div>
      </div>
    </section>
  );
}
