import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileSpreadsheet } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  createDraftQuotation,
  expireOverdueQuotations,
  getMyPaymentDetails,
  listAdminQuotations,
  sendQuotation,
} from '../../services/adminService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function AdminQuotationsPage() {
  useDocumentTitle('Quotations');

  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    bookingReference: '',
    amount: '',
    serviceCharge: '',
    validUntil: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [hasPaymentDetails, setHasPaymentDetails] = useState(false);

  async function loadQuotations() {
    setLoading(true);
    setError('');
    const [result, payResult] = await Promise.all([
      listAdminQuotations(),
      getMyPaymentDetails(),
    ]);
    if (result.error) {
      setError(result.error);
      setQuotations([]);
    } else {
      setQuotations(result.data || []);
    }
    setHasPaymentDetails(
      Boolean(payResult.data?.accountHolderName && payResult.data?.upiId)
    );
    setLoading(false);
  }

  useEffect(() => {
    loadQuotations();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.bookingReference.trim() || !form.amount || !form.validUntil) {
      toast.error('Enter booking reference, base amount, and valid until date.');
      return;
    }

    setSubmitting(true);
    const { error: createError } = await createDraftQuotation({
      bookingReference: form.bookingReference,
      amount: form.amount,
      serviceCharge: form.serviceCharge,
      validUntil: form.validUntil,
      notes: form.notes,
    });
    setSubmitting(false);

    if (createError) {
      toast.error(createError);
      return;
    }

    toast.success('Draft quotation created.');
    setForm({
      bookingReference: '',
      amount: '',
      serviceCharge: '',
      validUntil: '',
      notes: '',
    });
    loadQuotations();
  }

  async function handleSend(quotationId) {
    const { error: sendError } = await sendQuotation(quotationId);
    if (sendError) {
      toast.error(sendError);
      return;
    }
    toast.success('Quotation sent to customer.');
    loadQuotations();
  }

  async function handleExpireOverdue() {
    const { data, error: expireError } = await expireOverdueQuotations();
    if (expireError) {
      toast.error(expireError);
      return;
    }
    toast.success(`Expired ${data?.expired_count ?? 0} overdue quotation(s).`);
    loadQuotations();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quotations</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create draft quotations, send them to customers, and track responses.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExpireOverdue}
          className="btn-secondary"
        >
          Expire overdue quotations
        </button>
      </div>

      {!hasPaymentDetails ? (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          Only the assigned admin can send a quotation, and payment details must be saved in My Payment Details first.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="card-surface space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Create draft quotation
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="q-ref" className="field-label">
              Booking reference <span aria-hidden="true">*</span>
            </label>
            <input
              id="q-ref"
              type="text"
              required
              value={form.bookingReference}
              onChange={(e) =>
                setForm((p) => ({ ...p, bookingReference: e.target.value }))
              }
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="q-base" className="field-label">
              Base amount <span aria-hidden="true">*</span>
            </label>
            <input
              id="q-base"
              type="number"
              min="0"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="q-charge" className="field-label">
              Service charge
            </label>
            <input
              id="q-charge"
              type="number"
              min="0"
              step="0.01"
              value={form.serviceCharge}
              onChange={(e) =>
                setForm((p) => ({ ...p, serviceCharge: e.target.value }))
              }
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="q-valid" className="field-label">
              Valid until <span aria-hidden="true">*</span>
            </label>
            <input
              id="q-valid"
              type="datetime-local"
              required
              value={form.validUntil}
              onChange={(e) =>
                setForm((p) => ({ ...p, validUntil: e.target.value }))
              }
              className="field-input"
            />
          </div>
        </div>
        <div>
          <label htmlFor="q-notes" className="field-label">
            Notes
          </label>
          <textarea
            id="q-notes"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            className="field-input"
          />
        </div>
        <button type="submit" disabled={submitting} className="btn-primary">
          {submitting ? 'Creating...' : 'Create draft quotation'}
        </button>
      </form>

      {loading ? <LoadingState label="Loading quotations..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadQuotations} />
      ) : null}
      {!loading && !error && quotations.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No quotations found"
          description="Created and sent quotations will appear here."
        />
      ) : null}

      {!loading && !error && quotations.length > 0 ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Booking</th>
                <th scope="col" className="px-4 py-3">Base</th>
                <th scope="col" className="px-4 py-3">Service</th>
                <th scope="col" className="px-4 py-3">Total</th>
                <th scope="col" className="px-4 py-3">Valid until</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {quotations.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {q.bookingReference}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatCurrency(q.amount, q.currency)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatCurrency(q.serviceCharge, q.currency)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {formatCurrency(q.totalAmount, q.currency)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDateTime(q.validUntil)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={q.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {q.status === 'draft' ? (
                      <button
                        type="button"
                        disabled={!hasPaymentDetails}
                        onClick={() => handleSend(q.id)}
                        className="font-medium text-brand-800 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Send
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
