import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminAgencySettings,
  saveAdminAgencySettings,
} from '../../services/adminService';

const INITIAL_SETTINGS = {
  agencyName: '',
  phone: '',
  email: '',
  address: '',
  logoUrl: '',
  qrCodeUrl: '',
  upiId: '',
  currency: 'INR',
  paymentInstructions: '',
  termsText: '',
  privacyText: '',
  refundText: '',
  tatkalCustomerCutOffLabel: '',
  tatkalMaxPassengers: 4,
};

export default function AdminSettingsPage() {
  useDocumentTitle('Agency settings');

  const [form, setForm] = useState(INITIAL_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadSettings() {
    setLoading(true);
    setError('');
    const result = await getAdminAgencySettings();
    if (result.error) {
      setError(result.error);
    } else if (result.data) {
      setForm({ ...INITIAL_SETTINGS, ...result.data });
    }
    setLoading(false);
  }

  useEffect(() => {
    loadSettings();
  }, []);

  function updateField(field) {
    return (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    const { error: saveError } = await saveAdminAgencySettings(form);
    setSaving(false);

    if (saveError) {
      toast.error(saveError);
      return;
    }

    toast.success('Agency settings saved.');
  }

  if (loading) return <LoadingState label="Loading agency settings..." />;
  if (error) return <ErrorState message={error} onRetry={loadSettings} />;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Agency settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage agency contact details, payment instructions, policy text, and Tatkal cut-off rules.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="card-surface space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Business details
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-name" className="field-label">
                Agency name
              </label>
              <input
                id="set-name"
                type="text"
                value={form.agencyName}
                onChange={updateField('agencyName')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="field-label">
                Phone
              </label>
              <input
                id="set-phone"
                type="tel"
                value={form.phone}
                onChange={updateField('phone')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-email" className="field-label">
                Email
              </label>
              <input
                id="set-email"
                type="email"
                value={form.email}
                onChange={updateField('email')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-logo" className="field-label">
                Logo URL
              </label>
              <input
                id="set-logo"
                type="url"
                value={form.logoUrl}
                onChange={updateField('logoUrl')}
                className="field-input"
              />
            </div>
          </div>
          <div>
            <label htmlFor="set-address" className="field-label">
              Address
            </label>
            <textarea
              id="set-address"
              rows={2}
              value={form.address}
              onChange={updateField('address')}
              className="field-input"
            />
          </div>
        </section>

        <section className="card-surface space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Payment &amp; Tatkal settings
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="set-upi" className="field-label">
                UPI ID
              </label>
              <input
                id="set-upi"
                type="text"
                value={form.upiId}
                onChange={updateField('upiId')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-currency" className="field-label">
                Currency
              </label>
              <input
                id="set-currency"
                type="text"
                value={form.currency}
                onChange={updateField('currency')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-qr" className="field-label">
                QR code image URL
              </label>
              <input
                id="set-qr"
                type="url"
                value={form.qrCodeUrl}
                onChange={updateField('qrCodeUrl')}
                className="field-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-pay-instructions" className="field-label">
              Payment instructions
            </label>
            <textarea
              id="set-pay-instructions"
              rows={3}
              value={form.paymentInstructions}
              onChange={updateField('paymentInstructions')}
              className="field-input"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-tatkal-cutoff" className="field-label">
                Customer Tatkal request cut-off
              </label>
              <input
                id="set-tatkal-cutoff"
                type="text"
                value={form.tatkalCustomerCutOffLabel}
                onChange={updateField('tatkalCustomerCutOffLabel')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-tatkal-max" className="field-label">
                Max passengers per Tatkal request
              </label>
              <input
                id="set-tatkal-max"
                type="number"
                min="1"
                max="6"
                value={form.tatkalMaxPassengers}
                onChange={updateField('tatkalMaxPassengers')}
                className="field-input"
              />
            </div>
          </div>
        </section>

        <section className="card-surface space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Policy text
          </h2>
          <div>
            <label htmlFor="set-terms" className="field-label">
              Terms and Conditions
            </label>
            <textarea
              id="set-terms"
              rows={4}
              value={form.termsText}
              onChange={updateField('termsText')}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="set-privacy" className="field-label">
              Privacy Policy
            </label>
            <textarea
              id="set-privacy"
              rows={4}
              value={form.privacyText}
              onChange={updateField('privacyText')}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="set-refund" className="field-label">
              Refund and Cancellation Policy
            </label>
            <textarea
              id="set-refund"
              rows={4}
              value={form.refundText}
              onChange={updateField('refundText')}
              className="field-input"
            />
          </div>
        </section>

        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </form>
    </div>
  );
}
