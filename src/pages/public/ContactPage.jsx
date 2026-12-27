import { Mail, MapPin, Phone } from 'lucide-react';
import contactSupportImg from '../../assets/contact-support.webp';
import LoadingState from '../../components/common/LoadingState';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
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
    <section className="relative flex min-h-[calc(100dvh-65px)] flex-col justify-between overflow-hidden bg-[#ddebf2] lg:h-[calc(100dvh-65px)]">
      {/* Desktop full-height right-aligned image with seamless left-edge fade */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative w-full lg:absolute lg:inset-y-0 lg:right-0 lg:w-[68%]"
      >
        <img
          src={contactSupportImg}
          alt="Travel booking support desk with train, flight, and bus assistance"
          width={1200}
          height={675}
          loading="lazy"
          className="h-auto w-full object-contain lg:h-full lg:w-full lg:object-contain lg:object-right"
        />
        <div className="hidden lg:block lg:absolute lg:inset-y-0 lg:left-0 lg:w-56 lg:bg-gradient-to-r lg:from-[#ddebf2] lg:via-[#ddebf2]/85 lg:to-transparent" />
      </div>

      {/* Left-aligned contact details directly on the scene */}
      <div className="container-page relative z-10 flex flex-1 items-center py-8 lg:py-0">
        <div className="w-full max-w-md">
          <h1 className="animate-fade-up text-2xl font-bold text-slate-900 sm:text-3xl">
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
            <div className="animate-fade-up animate-delay-1 mt-6 space-y-4">
              {settings?.phone ? (
                <div className="flex items-start gap-3">
                  <Phone
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-600">
                      Phone
                    </p>
                    <a
                      href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                      className="mt-0.5 inline-block text-sm font-medium text-brand-900 hover:underline"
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
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-600">
                      Email
                    </p>
                    <a
                      href={`mailto:${settings.email}`}
                      className="mt-0.5 inline-block break-all text-sm font-medium text-brand-900 hover:underline"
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
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-600">
                      Address
                    </p>
                    <p className="mt-0.5 whitespace-pre-line text-sm text-slate-800">
                      {settings.address}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="animate-fade-up animate-delay-1 mt-4 text-sm text-slate-700">
              No information available
            </p>
          )}
        </div>
      </div>

      <QuietSceneFooter tone="dark" />
    </section>
  );
}
