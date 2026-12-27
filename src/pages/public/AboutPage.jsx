import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function AboutPage() {
  useDocumentTitle('About');
  const { settings } = useAgencySettings();

  const hasDetails = Boolean(
    settings?.agencyName ||
      settings?.aboutText ||
      settings?.address ||
      settings?.phone ||
      settings?.email
  );

  return (
    <div className="container-page max-w-4xl py-10 sm:py-12">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
        About Tatkal &amp; Normal Ticket Booking
      </h1>

      {hasDetails ? (
        <div className="card-surface mt-6 space-y-5 p-6 sm:p-8">
          {settings?.agencyName ? (
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Agency Name
              </h2>
              <p className="mt-1 text-base text-slate-900">{settings.agencyName}</p>
            </div>
          ) : null}

          {settings?.aboutText ? (
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Overview
              </h2>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">
                {settings.aboutText}
              </p>
            </div>
          ) : null}

          {settings?.address ? (
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Office Address
              </h2>
              <p className="mt-1 text-sm text-slate-700">{settings.address}</p>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="card-surface mt-6 p-6">
          <p className="text-sm text-slate-600">
            Agency details are not available right now.
          </p>
        </div>
      )}
    </div>
  );
}
