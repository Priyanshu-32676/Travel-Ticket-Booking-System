import { Car, CreditCard, Ticket } from 'lucide-react';
import { AUTH_HERO } from '../../utils/heroes';
import HeroPicture from '../common/HeroPicture';
import { COMPANY, TAGLINE_ENGLISH } from '../../config/brand';

const BENEFITS = [
  { icon: Car, label: 'Find or offer a shared ride' },
  { icon: Ticket, label: 'Ask for train and flight tickets' },
  { icon: CreditCard, label: 'Track payments and refunds' },
];

export default function AuthLayout({
  headlineStart = 'Har safar,',
  headlineHighlight = 'yaari ke saath.',
  description = `${TAGLINE_ENGLISH} Shared rides, tickets and payments in one place.`,
  children,
}) {
  return (
    <div className="bg-[#F5F7FB] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto flex max-w-[1160px] flex-col overflow-hidden rounded-2xl bg-white shadow-lift lg:flex-row">
        <div className="on-dark relative hidden flex-col justify-between bg-ink p-8 text-white lg:flex lg:w-[48%] lg:p-10">
          <div className="relative">
            <h2 className="text-4xl font-bold leading-[1.08]">
              {headlineStart}
              <span className="block text-glow">{headlineHighlight}</span>
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-300">{description}</p>
          </div>

          <div className="relative my-6 flex justify-center">
            <HeroPicture hero={AUTH_HERO} alt={`${COMPANY} digital ticket and journey illustration`} className="h-auto w-full max-w-[27rem]" />
          </div>

          <ul className="relative space-y-3 text-sm font-medium text-slate-200">
            {BENEFITS.map((b) => {
              const Icon = b.icon;
              return (
                <li key={b.label} className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-ink-soft text-glow">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{b.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-1 flex-col justify-center bg-white p-6 sm:p-10 lg:w-[52%]">
          {children}
        </div>
      </div>
    </div>
  );
}
