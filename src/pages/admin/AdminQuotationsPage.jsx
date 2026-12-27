import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileSpreadsheet } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  createOrSendQuotation,
  listAdminQuotations,
} from '../../services/adminService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function AdminQuotationsPage() {
  useDocumentTitle('Quotations');

  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    bookingReference: '',
    basePrice: '',
    serviceCharge: '',
    validUntil: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  async function loadQuotations() {
    setLoading(true);
    setError('');
    const result = await listAdminQuotations();
    if (result.error) {
      setError(result.error);
      setQuotations([]);
    } else {
      setQuotations(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadQuotations();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.bookingReference.trim() || !form.basePrice) {
      toast.error('Enter booking reference and base price.');
      return;
    }

    setSubmitting(true);
    const { error: sendError } = await createOrSendQuotation({
      bookingReference: form.bookingReference.trim(),
      basePrice: Number(form.basePrice),
      serviceCharge: Number(form.serviceCharge || 0),
      validUntil: form.validUntil,
      notes: form.notes.trim(),
    });
    setSubmitting(false);

    if (sendError) {
      toast.error(sendError);
      return;
    }

    toast.success('Quotation sent.');
    setForm({
      bookingReference: '',
      basePrice: '',
      serviceCharge: '',
      validUntil: '',
      notes: '',
    });
    loadQuotations();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quotations</h1>
        <p className="mt-1 text-sm text-slate-600">
          Prepare fare quotations and track customer responses.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Send quotation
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
              Base price <span aria-hidden="true">*</span>
            </label>
            <input
              id="q-base"
              type="number"
              min="0"
              step="0.01"
              required
              value={form.basePrice}
              onChange={(e) =>
                setForm((p) => ({ ...p, basePrice: e.target.value }))
              }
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
              Valid until
            </label>
            <input
              id="q-valid"
              type="datetime-local"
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
          {submitting ? 'Sending...' : 'Send quotation'}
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
          description="Sent quotations and customer responses will appear here."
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
                <th scope="col" className="px-4 py-3">Response</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {quotations.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {q.bookingReference}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatCurrency(q.basePrice, q.currency)}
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
                    {q.status ? <StatusBadge label={q.status} /> : null}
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
