import { formatCurrency } from '../../utils/formatters';

export default function PaymentInstructions({
  amount,
  currency = 'INR',
  collectorName,
  collectorUpiId,
  collectorQrUrl,
  paymentInstructions,
}) {
  const hasInstructions = Boolean(
    collectorQrUrl || collectorUpiId || collectorName || paymentInstructions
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
          {collectorQrUrl ? (
            <img
              src={collectorQrUrl}
              alt="Payment QR code"
              width={160}
              height={160}
              className="h-40 w-40 rounded-md border border-slate-200 bg-white object-contain p-1"
            />
          ) : null}

          <div className="space-y-2 text-sm text-slate-700">
            {collectorName ? (
              <div>
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Account holder
                </span>
                <p className="font-medium text-slate-900">{collectorName}</p>
              </div>
            ) : null}

            {collectorUpiId ? (
              <div>
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  UPI ID
                </span>
                <p className="font-mono text-sm font-semibold text-slate-900">
                  {collectorUpiId}
                </p>
              </div>
            ) : null}

            {paymentInstructions ? (
              <p className="whitespace-pre-line text-sm text-slate-700">
                {paymentInstructions}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          Payment details are not available right now.
        </p>
      )}
    </div>
  );
}
