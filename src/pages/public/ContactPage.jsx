import { Mail, MapPin, Phone } from 'lucide-react';
import contactSupportImg from '../../assets/contact-support.webp';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function ContactPage() {
  useDocumentTitle('Contact');
  const { settings } = useAgencySettings();

  const hasContact = Boolean(
    settings?.phone || settings?.email || settings?.address
  );

  return (
    <div className="container-page py-12 sm:py-16">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Contact</h1>

      <div
        className={`mt-6 grid gap-8 ${
          hasContact ? 'lg:grid-cols-2 lg:items-center' : 'max-w-2xl'
        }`}
      >
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <img
            src={contactSupportImg}
            alt="Travel booking support desk with train, flight, and bus assistance"
            width={1200}
            height={675}
            loading="lazy"
            className="h-64 w-full object-cover object-[68%_center] sm:h-80 lg:h-96"
          />
        </div>

        {hasContact ? (
          <div className="grid gap-4">
            {settings?.phone ? (
              <div className="card-surface flex items-start gap-3 p-5">
                <Phone
                  className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Phone</h2>
                  <a
                    href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                    className="mt-1 inline-block text-sm font-medium text-brand-800 hover:underline"
                  >
                    {settings.phone}
                  </a>
                </div>
              </div>
            ) : null}

            {settings?.email ? (
              <div className="card-surface flex items-start gap-3 p-5">
                <Mail
                  className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Email</h2>
                  <a
                    href={`mailto:${settings.email}`}
                    className="mt-1 inline-block break-all text-sm font-medium text-brand-800 hover:underline"
                  >
                    {settings.email}
                  </a>
                </div>
              </div>
            ) : null}

            {settings?.address ? (
              <div className="card-surface flex items-start gap-3 p-5">
                <MapPin
                  className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Address</h2>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
                    {settings.address}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
