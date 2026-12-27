import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck, ShieldAlert } from 'lucide-react';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const HOW_IT_WORKS = [
  {
    step: '1',
    title: 'Send your booking request',
    description:
      'Choose your travel type, route, dates, and passenger details, then review and submit your request.',
  },
  {
    step: '2',
    title: 'Review and accept the quotation',
    description:
      'The agency prepares a fare quotation with base price and service charge. Accept it before the validity window ends.',
  },
  {
    step: '3',
    title: 'Submit payment details',
    description:
      'Pay using the agency UPI ID or QR code, then submit your UTR number and payment receipt for verification.',
  },
  {
    step: '4',
    title: 'Download your verified ticket',
    description:
      'Once payment is verified and the ticket is issued, download your ticket directly from your account.',
  },
];

const SERVICES_SUMMARY = [
  {
    title: 'Train Tickets (Tatkal & Normal)',
    description:
      'Advance normal reservations and Tatkal ticket requests with class, boarding station, and berth preferences.',
  },
  {
    title: 'Flight Tickets',
    description:
      'Domestic and international flight booking requests with clear fare quotations.',
  },
  {
    title: 'Bus Tickets',
    description:
      'Intercity sleeper, semi-sleeper, and AC coach ticket requests.',
  },
  {
    title: 'Hotel & Travel Assistance',
    description:
      'Hotel stay requests and related travel coordination handled by the agency.',
  },
];

export default function HomePage() {
  useDocumentTitle('Home');
  const { settings } = useAgencySettings();
  const { isAuthenticated, role } = useAuth();

  const bookTicketTarget = isAuthenticated
    ? role === 'admin'
      ? '/admin/bookings'
      : '/customer/bookings/new'
    : '/login';

  const hasContactInfo = Boolean(
    settings?.phone || settings?.email || settings?.address
  );

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-slate-200 bg-white py-12 sm:py-16">
        <div className="container-page max-w-4xl">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
            Tatkal &amp; Normal Ticket Booking
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Request train, flight, bus, and hotel bookings with clear quotations and verified delivery.
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-600">
            Submit your journey and passenger details online. Review the fare quotation, submit your payment proof, and download your issued ticket from your account.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to={bookTicketTarget} className="btn-primary">
              <span>Book a ticket</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/services" className="btn-secondary">
              View services
            </Link>
          </div>
        </div>
      </section>

      {/* Tatkal & Normal Booking Explained */}
      <section className="py-12">
        <div className="container-page">
          <h2 className="text-xl font-semibold text-slate-900">
            Tatkal and Normal booking
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Understand how railway booking windows and request rules apply before you submit.
          </p>

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="card-surface p-6">
              <div className="flex items-center gap-2 text-brand-800">
                <Clock className="h-5 w-5" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900">
                  Tatkal Booking
                </h3>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Opens one day before the train departs its originating station: 10:00 AM IST for AC classes and 11:00 AM IST for non-AC classes.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Authorised agents can book from 10:30 AM IST for AC classes and 11:30 AM IST for non-AC classes.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Up to 4 passengers per Tatkal request (subject to current railway rules).
                  </span>
                </li>
                <li className="flex items-start gap-2 text-amber-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    Submitting a Tatkal request does not guarantee a confirmed ticket.
                  </span>
                </li>
              </ul>
            </div>

            <div className="card-surface p-6">
              <div className="flex items-center gap-2 text-brand-800">
                <FileCheck className="h-5 w-5" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900">
                  Normal Booking
                </h3>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Suitable for planned journeys within the standard advance reservation period.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Specify train number or name, preferred class, boarding station, and berth preference.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                  <span>
                    Receive an itemised fare quotation before making any payment.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="border-t border-slate-200 bg-white py-12">
        <div className="container-page">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Services</h2>
              <p className="mt-1 text-sm text-slate-600">
                Booking assistance across rail, air, road, and accommodation.
              </p>
            </div>
            <Link to="/services" className="text-sm font-medium text-brand-800 hover:underline">
              All services
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {SERVICES_SUMMARY.map((item) => (
              <div key={item.title} className="rounded-lg border border-slate-200 p-5">
                <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How Booking Works */}
      <section className="border-t border-slate-200 py-12">
        <div className="container-page">
          <h2 className="text-xl font-semibold text-slate-900">How booking works</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <li key={item.step} className="card-surface p-5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-brand-800 text-xs font-semibold text-white">
                  {item.step}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{item.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Contact Details from Agency Settings */}
      {hasContactInfo ? (
        <section className="border-t border-slate-200 bg-white py-12">
          <div className="container-page">
            <h2 className="text-xl font-semibold text-slate-900">Contact details</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
              {settings?.phone ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Phone
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.phone}
                  </dd>
                </div>
              ) : null}
              {settings?.email ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Email
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.email}
                  </dd>
                </div>
              ) : null}
              {settings?.address ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Address
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.address}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>
      ) : null}
    </div>
  );
}
