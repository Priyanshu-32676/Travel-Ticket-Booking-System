import { Mail, MapPin, Phone } from 'lucide-react';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function ContactPage() {
  useDocumentTitle('Contact');
  const { settings } = useAgencySettings();

  const hasContact = Boolean(
    settings?.phone || settings?.email || settings?.address
  );

  return (
    <div className="container-page max-w-4xl py-10 sm:py-12">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Contact</h1>
      <p className="mt-2 text-sm text-slate-600">
        Reach the agency using the verified contact details below.
      </p>

      {hasContact ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {settings?.phone ? (
            <div className="card-surface flex items-start gap-3 p-5">
              <Phone className="mt-0.5 h-5 w-5 text-brand-800" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Phone</h2>
                <p className="mt-1 text-sm text-slate-700">{settings.phone}</p>
              </div>
            </div>
          ) : null}

          {settings?.email ? (
            <div className="card-surface flex items-start gap-3 p-5">
              <Mail className="mt-0.5 h-5 w-5 text-brand-800" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Email</h2>
                <p className="mt-1 text-sm text-slate-700">{settings.email}</p>
              </div>
            </div>
          ) : null}

          {settings?.address ? (
            <div className="card-surface flex items-start gap-3 p-5 sm:col-span-2">
              <MapPin className="mt-0.5 h-5 w-5 text-brand-800" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Address</h2>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
                  {settings.address}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="card-surface mt-6 p-6">
          <p className="text-sm text-slate-600">
            Contact details are not available right now.
          </p>
        </div>
      )}
    </div>
  );
}
