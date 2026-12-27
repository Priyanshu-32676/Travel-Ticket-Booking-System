import { useEffect, useState } from 'react';
import { Mail, Phone, User } from 'lucide-react';
import contactSupportImg from '../../assets/contact-support.webp';
import LoadingState from '../../components/common/LoadingState';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function ContactPage() {
  useDocumentTitle('Contact');

  // Primary admin public read endpoint/view is not yet available in the backend
  // contract, so we do not guess table/column names.
  const [contact, setContact] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setContact(null);
    setLoading(false);
    setError(null);
  }, []);

  function handleRetry() {
    window.location.reload();
  }

  const hasContact = Boolean(
    contact?.name || contact?.phone || contact?.email
  );

  return (
    <section className="relative flex min-h-[calc(100dvh-65px)] flex-col justify-between overflow-hidden bg-[#ddebf2] lg:h-[calc(100dvh-65px)]">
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
              {contact?.name ? (
                <div className="flex items-start gap-3">
                  <User
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-800"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-600">
                      Name
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-slate-900">
                      {contact.name}
                    </p>
                  </div>
                </div>
              ) : null}

              {contact?.phone ? (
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
                      href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                      className="mt-0.5 inline-block text-sm font-medium text-brand-900 hover:underline"
                    >
                      {contact.phone}
                    </a>
                  </div>
                </div>
              ) : null}

              {contact?.email ? (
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
                      href={`mailto:${contact.email}`}
                      className="mt-0.5 inline-block break-all text-sm font-medium text-brand-900 hover:underline"
                    >
                      {contact.email}
                    </a>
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
