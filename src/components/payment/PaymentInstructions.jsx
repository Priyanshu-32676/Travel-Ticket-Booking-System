import { useAgencySettings } from '../../hooks/useAgencySettings';
import { formatCurrency } from '../../utils/formatters';

export default function PaymentInstructions({ amount, currency = 'INR' }) {
  const { settings } = useAgencySettings();

  const hasInstructions = Boolean(
    settings?.qrCodeUrl || settings?.upiId || settings?.paymentInstructions
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Payment details
        </h3>
        {amount !== undefined && amount !== null ? (
          <p className="text-base font-bold text-brand-900">
            Payable: {formatCurrency(amount, currency)}
          </p>
        ) : null}
      </div>

      {hasInstructions ? (
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
          {settings?.qrCodeUrl ? (
            <img
              src={settings.qrCodeUrl}
              alt="Agency UPI payment QR code"
              width={160}
              height={160}
              className="h-40 w-40 rounded-md border border-slate-200 bg-white object-contain p-1"
            />
          ) : null}

          <div className="space-y-2 text-sm text-slate-700">
            {settings?.upiId ? (
              <div>
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  UPI ID
                </span>
                <p className="font-mono text-sm font-semibold text-slate-900">
                  {settings.upiId}
                </p>
              </div>
            ) : null}

            {settings?.paymentInstructions ? (
              <p className="whitespace-pre-line text-sm text-slate-700">
                {settings.paymentInstructions}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          Agency payment details are not available right now.
        </p>
      )}
    </div>
  );
}
