import { CreditCard, Ticket, Briefcase } from 'lucide-react';
import authHero from '../../assets/auth-hero.webp';

const BENEFITS = [
  { icon: Briefcase, label: 'Manage your bookings' },
  { icon: Ticket, label: 'Download digital tickets' },
  { icon: CreditCard, label: 'Track payments and refunds' },
];

export default function AuthLayout({
  headlineStart = 'Your next journey',
  headlineHighlight = 'starts here.',
  description = 'Manage your travel requests, quotations and tickets in one convenient place.',
  children,
}) {
  return (
    <div className="bg-[#F5F7FB] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto flex max-w-[1160px] flex-col overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-xl lg:flex-row">
        <div className="hidden flex-col justify-between bg-[#0B1739] p-8 text-white lg:flex lg:w-[48%] lg:p-10">
          <div>
            <span className="inline-block rounded-full border border-white/15 bg-[#142650] px-3 py-1 text-xs font-bold text-[#F97316]">
              YatraSetu Travels
            </span>
            <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight">
              {headlineStart}
              <span className="block text-[#F97316]">{headlineHighlight}</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{description}</p>
          </div>

          <div className="my-6 flex justify-center">
            <img
              src={authHero}
              alt="YatraSetu Travels digital ticket and journey illustration"
              className="max-h-60 w-auto max-w-full object-contain drop-shadow-[0_16px_32px_rgba(0,0,0,0.4)]"
            />
          </div>

          <ul className="space-y-2.5 text-xs font-semibold text-slate-200">
            {BENEFITS.map((b) => {
              const Icon = b.icon;
              return (
                <li key={b.label} className="flex items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#142650] text-[#F97316]">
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
