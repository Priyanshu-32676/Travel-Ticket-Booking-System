import { useEffect, useState } from 'react';
import { Download, Maximize2, X } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export default function PaymentInstructions({
  amount,
  currency = 'INR',
  collectorName,
  collectorUpiId,
  collectorQrUrl,
  paymentInstructions,
}) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!zoomed) return undefined;
    function handleKeyDown(e) {
      if (e.key === 'Escape') setZoomed(false);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomed]);

  async function handleDownloadQr() {
    if (!collectorQrUrl) return;
    try {
      const response = await fetch(collectorQrUrl);
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'payment-qr.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(collectorQrUrl, '_blank', 'noopener,noreferrer');
    }
  }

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
        <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-start">
          {collectorQrUrl ? (
            <div className="w-full max-w-[360px] space-y-2 md:w-[360px] md:shrink-0">
              <button
                type="button"
                onClick={() => setZoomed(true)}
                aria-label="Enlarge payment QR code"
                className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white p-2 text-left transition-shadow hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <img
                  src={collectorQrUrl}
                  alt="Payment QR code"
                  className="aspect-square w-full object-contain"
                />
                <span className="mt-1.5 flex items-center justify-center gap-1 text-xs font-medium text-slate-500">
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tap to enlarge</span>
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                className="btn-secondary w-full"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download QR</span>
              </button>
            </div>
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

      {zoomed && collectorQrUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged payment QR code"
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="motion-enter relative w-full max-w-lg rounded-2xl bg-white p-4 shadow-lg"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                Payment QR code
              </p>
              <button
                type="button"
                onClick={() => setZoomed(false)}
                aria-label="Close enlarged QR code"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={collectorQrUrl}
              alt="Payment QR code enlarged"
              className="mx-auto max-h-[75vh] w-full rounded object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
