import { Car, CreditCard, Ticket } from 'lucide-react';
import { AUTH_HERO } from '../../utils/heroes';
import HeroPicture from '../common/HeroPicture';
import { Hills } from '../look/Scene';
import { COMPANY, TAGLINE_ENGLISH } from '../../config/brand';

const BENEFITS = [[Car, 'Find or offer a shared ride'], [Ticket, 'Ask for train and flight tickets'], [CreditCard, 'Track payments and refunds']];

// Two halves on a wide screen: the journey under its sky, and the form. On a phone the form lies over the foot of the picture.
export default function AuthLayout({ headlineStart = 'Har safar,', headlineHighlight = 'yaari ke saath.', description = `${TAGLINE_ENGLISH} Shared rides, tickets and payments in one place.`, children }) {
  return (
    <div className="v-auth">
      <div className="v-scene v-auth-scene">
        <div className="v-sky" aria-hidden="true"><span className="v-stars" /><span className="v-orb" /><Hills /></div>
        <div className="v-auth-words">
          <h2 className="v-h1">{headlineStart} <span className="v-hot-word">{headlineHighlight}</span></h2>
          <p className="v-hero-text">{description}</p>
          <ul className="v-auth-points">{BENEFITS.map(([Icon, label]) => <li key={label}><Icon className="h-4 w-4 shrink-0 text-action-700" aria-hidden="true" />{label}</li>)}</ul>
        </div>
        <HeroPicture hero={AUTH_HERO} alt={`${COMPANY} digital ticket and journey illustration`} className="v-auth-pic" />
      </div>
      <div className="v-auth-form"><div className="v-panel">{children}</div></div>
    </div>
  );
}
