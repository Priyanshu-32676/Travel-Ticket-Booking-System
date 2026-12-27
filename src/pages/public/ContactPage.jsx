import { Mail, MapPin, Phone } from 'lucide-react';
import contactSupportImg from '../../assets/contact-support.webp';
import LoadingState from '../../components/common/LoadingState';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function ContactPage() {
  useDocumentTitle('Contact');
  const { settings, loading, error, retry } = useAgencySettings();

  const hasContact = Boolean(
    settings?.phone || settings?.email || settings?.address
  );

  function handleRetry() {
    if (typeof retry === 'function') {
      retry();
    } else {
      window.location.reload();
    }
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="card-surface grid overflow-hidden lg:grid-cols-2 lg:items-stretch">
        <div className="bg-slate-100">
          <img
            src={contactSupportImg}
            alt="Travel booking support desk with train, flight, and bus assistance"
            width={1200}
            height={675}
            loading="lazy"
            className="h-64 w-full object-cover object-[70%_center] sm:h-80 lg:h-full lg:min-h-[420px]"
          />
        </div>

        <div className="flex flex-col justify-center p-6 sm:p-10">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            Contact
          </h1>

          {loading ? (
            <div className="mt-4">
              <LoadingState label="Loading contact details..." />
            </div>
          ) : error ? (
            <div className="mt-4 space-y-3" role="alert">
              <p className="text-sm text-red-700">
                Unable to load contact details
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="btn-secondary"
              >
                Retry
              </button>
            </div>
          ) : hasContact ? (
            <div className="mt-6 space-y-4">
              {settings?.phone ? (
                <div className="flex items-start gap-3">
                  <Phone
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Phone
                    </p>
                    <a
                      href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                      className="mt-0.5 inline-block text-sm font-medium text-brand-800 hover:underline"
                    >
                      {settings.phone}
                    </a>
                  </div>
                </div>
              ) : null}

              {settings?.email ? (
                <div className="flex items-start gap-3">
                  <Mail
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Email
                    </p>
                    <a
                      href={`mailto:${settings.email}`}
                      className="mt-0.5 inline-block break-all text-sm font-medium text-brand-800 hover:underline"
                    >
                      {settings.email}
                    </a>
                  </div>
                </div>
              ) : null}

              {settings?.address ? (
                <div className="flex items-start gap-3">
                  <MapPin
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Address
                    </p>
                    <p className="mt-0.5 whitespace-pre-line text-sm text-slate-700">
                      {settings.address}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">
              No information available
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
