import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';
import { humanCheck } from '../utils/humanCheck';
import { looksLikeEmail, normalizePhoneE164 } from '../utils/formatters';

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }
  return null;
}

export async function registerCustomer({ fullName, email, phone, password }) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady.error };

  const normalizedPhone = normalizePhoneE164(phone, '+91');
  if (!normalizedPhone) {
    return {
      data: null,
      error: 'Please enter a valid mobile number (10 digits or international format).',
    };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        ...(await humanCheck()),
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: fullName.trim(),
          phone: normalizedPhone,
        },
      },
    });

    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }

    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function signInWithEmail({ email, password }) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady.error };

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: (email || '').trim().toLowerCase(),
      password,
      options: await humanCheck(),
    });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function signInWithEmailOrPhone({ identifier, password }) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady.error };

  const trimmed = (identifier || '').trim();
  let credentials;

  if (looksLikeEmail(trimmed)) {
    credentials = { email: trimmed.toLowerCase(), password };
  } else {
    const normalizedPhone = normalizePhoneE164(trimmed, '+91');
    if (!normalizedPhone) {
      return {
        data: null,
        error: 'Enter a valid email address or mobile number.',
      };
    }
    credentials = { phone: normalizedPhone, password };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ ...credentials, options: await humanCheck() });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function requestPasswordReset(email) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady.error };

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      {
        ...(await humanCheck()),
        redirectTo: `${window.location.origin}/reset-password`,
      }
    );

    if (error) {
      return { error: toFriendlyError(error) };
    }
    return { error: null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function updatePassword(newPassword) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady.error };

  try {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      return { error: toFriendlyError(error) };
    }
    return { error: null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function resendVerificationEmail(email) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady.error };

  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        ...(await humanCheck()),
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) {
      return { error: toFriendlyError(error) };
    }
    return { error: null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}
