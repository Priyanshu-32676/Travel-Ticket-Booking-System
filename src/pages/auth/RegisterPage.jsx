import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PasswordInput from '../../components/common/PasswordInput';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { registerCustomer } from '../../services/authService';
import { normalizePhoneE164 } from '../../utils/formatters';
import { isValidEmail, isValidPhone, validatePassword } from '../../utils/validators';

export default function RegisterPage() {
  useDocumentTitle('Register');
  const navigate = useNavigate();
  const { settings } = useAgencySettings();
  const hasApprovedPolicies = Boolean(settings?.termsText && settings?.privacyText);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const fullNameRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);

  function validateField(name, value, currentForm = form) {
    switch (name) {
      case 'fullName':
        return value.trim().length >= 2 ? '' : 'Enter your full name.';
      case 'email':
        return isValidEmail(value) ? '' : 'Enter a valid email address.';
      case 'phone':
        return isValidPhone(value)
          ? ''
          : 'Enter a valid mobile number (10 digits for +91 or international format).';
      case 'password':
        return validatePassword(value);
      case 'confirmPassword':
        return value === currentForm.password ? '' : 'Passwords do not match.';
      case 'acceptedTerms':
        return value ? '' : 'You must accept the Terms and Privacy Policy.';
      default:
        return '';
    }
  }

  function handleChange(field) {
    return (e) => {
      const value = field === 'acceptedTerms' ? e.target.checked : e.target.value;
      const next = { ...form, [field]: value };
      setForm(next);
      if (errors[field]) {
        setErrors((prev) => ({ ...prev, [field]: '' }));
      }
    };
  }

  function handleBlur(field) {
    return () => {
      const message = validateField(field, form[field]);
      if (message) {
        setErrors((prev) => ({ ...prev, [field]: message }));
      }
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!hasApprovedPolicies) return;

    const nextErrors = {
      fullName: validateField('fullName', form.fullName),
      email: validateField('email', form.email),
      phone: validateField('phone', form.phone),
      password: validateField('password', form.password),
      confirmPassword: validateField('confirmPassword', form.confirmPassword),
      acceptedTerms: validateField('acceptedTerms', form.acceptedTerms),
    };

    const hasError = Object.values(nextErrors).some(Boolean);
    if (hasError) {
      setErrors(nextErrors);
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.phone) phoneRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const { error } = await registerCustomer({
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
      password: form.password,
    });
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Registration submitted. Check your email to verify your account.');
    navigate('/verify-email', {
      replace: true,
      state: { email: form.email.trim() },
    });
  }

  const formattedPhonePreview = normalizePhoneE164(form.phone, '+91');

  return (
    <div className="container-page max-w-md py-10 sm:py-12">
      <div className="card-surface p-6 sm:p-8">
        <h1 id="register-heading" className="text-2xl font-bold text-slate-900">
          Create an account
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Register to submit booking requests, review quotations, and download tickets.
        </p>

        {!hasApprovedPolicies ? (
          <div
            role="status"
            className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          >
            New registrations are temporarily unavailable. Please check back later.
          </div>
        ) : null}

        <form
          method="POST"
          noValidate
          aria-labelledby="register-heading"
          onSubmit={handleSubmit}
          className="mt-6 space-y-4"
        >
          <fieldset disabled={!hasApprovedPolicies || submitting} className="space-y-4">
            <legend className="sr-only">Account registration details</legend>

            <div>
              <label htmlFor="reg-full-name" className="field-label">
                Full name <span aria-hidden="true">*</span>
              </label>
              <input
                ref={fullNameRef}
                id="reg-full-name"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                value={form.fullName}
                onChange={handleChange('fullName')}
                onBlur={handleBlur('fullName')}
                aria-invalid={errors.fullName ? 'true' : undefined}
                aria-describedby={errors.fullName ? 'reg-full-name-error' : undefined}
                className="field-input"
              />
              {errors.fullName ? (
                <p id="reg-full-name-error" className="field-error" role="alert">
                  {errors.fullName}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="reg-email" className="field-label">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                ref={emailRef}
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={form.email}
                onChange={handleChange('email')}
                onBlur={handleBlur('email')}
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? 'reg-email-error' : undefined}
                className="field-input"
              />
              {errors.email ? (
                <p id="reg-email-error" className="field-error" role="alert">
                  {errors.email}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="reg-phone" className="field-label">
                Mobile number <span aria-hidden="true">*</span>
              </label>
              <p id="reg-phone-hint" className="mb-1.5 text-xs text-slate-500">
                Saved in international format (+91 default for 10-digit Indian numbers).
                {formattedPhonePreview ? ` Will be saved as ${formattedPhonePreview}.` : ''}
              </p>
              <input
                ref={phoneRef}
                id="reg-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="9876543210 or +919876543210"
                value={form.phone}
                onChange={handleChange('phone')}
                onBlur={handleBlur('phone')}
                aria-invalid={errors.phone ? 'true' : undefined}
                aria-describedby={`reg-phone-hint${errors.phone ? ' reg-phone-error' : ''}`}
                className="field-input"
              />
              {errors.phone ? (
                <p id="reg-phone-error" className="field-error" role="alert">
                  {errors.phone}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="reg-password" className="field-label">
                Password <span aria-hidden="true">*</span>
              </label>
              <p id="reg-password-hint" className="mb-1.5 text-xs text-slate-500">
                Minimum 8 characters.
              </p>
              <PasswordInput
                id="reg-password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={form.password}
                onChange={handleChange('password')}
                onBlur={handleBlur('password')}
                error={errors.password}
                describedBy="reg-password-hint"
              />
              {errors.password ? (
                <p id="reg-password-error" className="field-error" role="alert">
                  {errors.password}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="reg-confirm-password" className="field-label">
                Confirm password <span aria-hidden="true">*</span>
              </label>
              <PasswordInput
                id="reg-confirm-password"
                name="confirmPassword"
                autoComplete="new-password"
                minLength={8}
                required
                value={form.confirmPassword}
                onChange={handleChange('confirmPassword')}
                onBlur={handleBlur('confirmPassword')}
                error={errors.confirmPassword}
              />
              {errors.confirmPassword ? (
                <p id="reg-confirm-password-error" className="field-error" role="alert">
                  {errors.confirmPassword}
                </p>
              ) : null}
            </div>

            <div className="pt-1">
              <div className="flex items-start gap-2.5">
                <input
                  id="reg-terms"
                  name="acceptedTerms"
                  type="checkbox"
                  required
                  checked={form.acceptedTerms}
                  onChange={handleChange('acceptedTerms')}
                  aria-invalid={errors.acceptedTerms ? 'true' : undefined}
                  aria-describedby={errors.acceptedTerms ? 'reg-terms-error' : undefined}
                  className="mt-1 h-4 w-4 rounded border-slate-300 accent-brand-800"
                />
                <label htmlFor="reg-terms" className="text-sm text-slate-700">
                  I accept the{' '}
                  {settings?.termsText ? (
                    <Link to="/terms" className="font-medium text-brand-800 hover:underline">
                      Terms
                    </Link>
                  ) : (
                    'Terms'
                  )}{' '}
                  and{' '}
                  {settings?.privacyText ? (
                    <Link to="/privacy" className="font-medium text-brand-800 hover:underline">
                      Privacy Policy
                    </Link>
                  ) : (
                    'Privacy Policy'
                  )}
                  .
                </label>
              </div>
              {errors.acceptedTerms ? (
                <p id="reg-terms-error" className="field-error" role="alert">
                  {errors.acceptedTerms}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={!hasApprovedPolicies || submitting}
              className="btn-primary w-full"
            >
              {submitting ? 'Creating account...' : 'Create account'}
            </button>
          </fieldset>
        </form>

        <p className="mt-5 text-sm text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-brand-800 hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
