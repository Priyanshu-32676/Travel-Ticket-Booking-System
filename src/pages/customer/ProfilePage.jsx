import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import DeleteAccount from '../../components/account/DeleteAccount';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import SavedPassengers from '../../components/booking/SavedPassengers';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getMyProfile, updateMyProfile } from '../../services/profileService';
import { normalizePhoneE164 } from '../../utils/formatters';
import { isValidPhone } from '../../utils/validators';

export default function ProfilePage() {
  useDocumentTitle('Profile');
  const { user, role } = useAuth();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  async function loadProfile() {
    setLoading(true);
    setError('');
    const { data, error: profileError } = await getMyProfile();
    if (profileError) {
      setError(profileError);
    } else if (data) {
      setFullName(data.fullName || '');
      setPhone(data.phone || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    const nextErrors = {};
    if (fullName.trim().length < 2) {
      nextErrors.fullName = 'Enter your full name.';
    }
    if (phone.trim() && !isValidPhone(phone)) {
      nextErrors.phone =
        'Enter a valid mobile number (10 digits for +91 or international format).';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    const { error: updateError } = await updateMyProfile({
      fullName: fullName.trim(),
      phone: phone.trim() ? normalizePhoneE164(phone, '+91') : null,
    });
    setSaving(false);

    if (updateError) {
      toast.error(updateError);
      return;
    }

    toast.success('Profile updated.');
  }

  if (loading) return <LoadingState label="Loading profile..." />;
  if (error) return <ErrorState message={error} onRetry={loadProfile} />;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-ink">Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your name and mobile number.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="card-surface space-y-4 p-6">
        <div>
          <label htmlFor="profile-name" className="field-label">
            Full name <span aria-hidden="true">*</span>
          </label>
          <input
            id="profile-name"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (errors.fullName) setErrors((p) => ({ ...p, fullName: '' }));
            }}
            aria-invalid={errors.fullName ? 'true' : undefined}
            aria-describedby={errors.fullName ? 'profile-name-error' : undefined}
            className="field-input"
          />
          {errors.fullName ? (
            <p id="profile-name-error" className="field-error" role="alert">
              {errors.fullName}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="profile-phone" className="field-label">
            Mobile number
          </label>
          <input
            id="profile-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
            }}
            aria-invalid={errors.phone ? 'true' : undefined}
            aria-describedby={errors.phone ? 'profile-phone-error' : undefined}
            className="field-input"
          />
          {errors.phone ? (
            <p id="profile-phone-error" className="field-error" role="alert">
              {errors.phone}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="profile-email" className="field-label">
            Email address
          </label>
          <input
            id="profile-email"
            type="email"
            value={user?.email || ''}
            readOnly
            disabled
            className="field-input"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-role" className="field-label">
              Account role
            </label>
            <input
              id="profile-role"
              type="text"
              value={role || ''}
              readOnly
              disabled
              className="field-input capitalize"
            />
          </div>
          <div>
            <label htmlFor="profile-user-id" className="field-label">
              User ID
            </label>
            <input
              id="profile-user-id"
              type="text"
              value={user?.id || ''}
              readOnly
              disabled
              className="field-input font-mono text-xs"
            />
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
      <SavedPassengers />
      <section id="delete" aria-labelledby="delete-account" className="card-surface scroll-mt-20 p-6">
        <h2 id="delete-account" className="text-xl font-semibold text-ink">Delete your account</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">We delete your personal data and close the account. <Link to="/delete-account" className="font-semibold underline">What is deleted and what stays</Link></p>
        <DeleteAccount />
      </section>
    </div>
  );
}
