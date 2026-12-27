import { Info, Mail, MapPin, Phone } from 'lucide-react';
import contactSupportImg from '../../assets/contact-support.webp';
import LoadingState from '../../components/common/LoadingState';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function ContactPage() {
  useDocumentTitle('Contact');
  const { settings, loading, error, retry } = useAgencySettings();

  const phone = settings?.phone?.trim() || '';
  const email = settings?.email?.trim() || '';
  const address = settings?.address?.trim() || '';
  const agencyName = settings?.agencyName?.trim() || '';

  const hasContactDetails = Boolean(phone || email || address);

  const rows = [
    phone
      ? {
          key: 'phone',
          label: 'Phone',
          value: phone,
          href: `tel:${phone.replace(/\s+/g, '')}`,
          icon: Phone,
        }
      : null,
    email
      ? {
          key: 'email',
          label: 'Email',
          value: email,
          href: `mailto:${email}`,
          icon: Mail,
        }
      : null,
    address
      ? {
          key: 'address',
          label: 'Address',
          value: address,
          href: null,
          icon: MapPin,
        }
      : null,
  ].filter(Boolean);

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
        <div className="animate-fade-up contact-card-lift w-full overflow-hidden rounded-[20px] border border-sky-900/5 bg-[#f7fbfe]/92 shadow-[0_18px_45px_-15px_rgba(15,41,66,0.12)] lg:max-w-[440px]">
          <div className="h-[3px] w-full bg-[#0ea5e9]" aria-hidden="true" />

          <div className="p-7 sm:p-8">
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Contact
            </h1>

            {hasContactDetails && agencyName ? (
              <p className="mt-1 text-sm font-medium text-slate-600">
                {agencyName}
              </p>
            ) : null}

            {loading ? (
              <div className="mt-5">
                <LoadingState label="Loading contact details..." />
              </div>
            ) : error ? (
              <div className="mt-5 space-y-3" role="alert">
                <p className="text-sm text-red-700">
                  Unable to load contact details
                </p>
                <button
                  type="button"
                  onClick={retry}
                  className="btn-secondary"
                >
                  Retry
                </button>
              </div>
            ) : hasContactDetails ? (
              <div className="mt-6 space-y-4">
                {rows.map(({ key, label, value, href, icon: Icon }, idx) => (
                  <div
                    key={key}
                    className={`animate-fade-up group flex items-start gap-3.5 animate-delay-${
                      idx + 1
                    }`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e6f4fb] text-brand-800 transition-colors duration-200 group-hover:bg-action-500 group-hover:text-white">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        {label}
                      </p>
                      {href ? (
                        <a
                          href={href}
                          className="mt-0.5 block break-words text-base font-medium text-slate-900 hover:text-brand-800 hover:underline"
                        >
                          {value}
                        </a>
                      ) : (
                        <p className="mt-0.5 whitespace-pre-line break-words text-base font-medium text-slate-900">
                          {value}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center justify-center gap-2 py-4 text-center text-slate-600">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e6f4fb] text-brand-800">
                  <Info className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium">No information available</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <QuietSceneFooter />
    </section>
  );
}
