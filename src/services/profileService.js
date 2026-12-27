import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export async function getMyProfile() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { data: null, error: toFriendlyError(userError, 'Please log in to continue.') };
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, phone')
      .eq('id', user.id)
      .single();

    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }

    return {
      data: {
        id: data.id,
        fullName: data.full_name || '',
        phone: data.phone || '',
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function updateMyProfile({ fullName, phone }) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { data: null, error: toFriendlyError(userError, 'Please log in to continue.') };
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        phone,
      })
      .eq('id', user.id)
      .select('id, full_name, phone')
      .single();

    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }

    return {
      data: {
        id: data.id,
        fullName: data.full_name || '',
        phone: data.phone || '',
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}
