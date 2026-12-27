import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PasswordInput from '../../components/common/PasswordInput';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { updatePassword } from '../../services/authService';
import { validatePassword } from '../../utils/validators';

export default function ResetPasswordPage() {
  useDocumentTitle('Reset password');
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const pwError = validatePassword(password);
    const confirmError =
      confirmPassword === password ? '' : 'Passwords do not match.';

    if (pwError || confirmError) {
      setErrors({ password: pwError, confirmPassword: confirmError });
      return;
    }

    setSubmitting(true);
    const { error } = await updatePassword(password);
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Password updated. You can now log in.');
    navigate('/login', { replace: true });
  }

  return (
    <div className="container-page max-w-md py-10 sm:py-12">
      <div className="card-surface p-6 sm:p-8">
        <h1 id="reset-heading" className="text-2xl font-bold text-slate-900">
          Reset password
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose a new password for your account.
        </p>

        <form
          method="POST"
          noValidate
          aria-labelledby="reset-heading"
          onSubmit={handleSubmit}
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="reset-password" className="field-label">
              New password <span aria-hidden="true">*</span>
            </label>
            <PasswordInput
              id="reset-password"
              name="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: '' }));
              }}
              error={errors.password}
            />
            {errors.password ? (
              <p id="reset-password-error" className="field-error" role="alert">
                {errors.password}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="field-label">
              Confirm new password <span aria-hidden="true">*</span>
            </label>
            <PasswordInput
              id="reset-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errors.confirmPassword) {
                  setErrors((p) => ({ ...p, confirmPassword: '' }));
                }
              }}
              error={errors.confirmPassword}
            />
            {errors.confirmPassword ? (
              <p id="reset-confirm-password-error" className="field-error" role="alert">
                {errors.confirmPassword}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full"
          >
            {submitting ? 'Updating password...' : 'Update password'}
          </button>
        </form>

        <p className="mt-5 text-sm text-slate-600">
          <Link to="/login" className="font-medium text-brand-800 hover:underline">
            Back to Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
